const Ability = require('../ability');
const {FunnyDeaths} = require('../constant');
const {Party, DeathType} = require('../enum');
const Gang = require('../gang');
const {Death} = require('../type');
const {gameConfig, symbols, randomItem, vietsub} = require('../helper');
const History = require('../History');
const Manager = require('../Manager')
const asyncWait = async time => {
	return new Promise(resolve => {
		setTimeout(() => {
			resolve();
		}, time);
	});
};
module.exports = class World extends Manager {
	constructor(options) {
		super();
		const {game} = options;
		this.game = game;
		this.history = new History();
		this.ddAlive = new Array(this.items.length).fill(true);
		this.gangs = [];
		this.isEnd = false;
		this.winners = [];
		if (!this.game.promptTracker) this.game.promptTracker = new Set();
	}

	// 	 ____ ___  ____  _____
	//  / ___/ _ \|  _ \| ____|
	// | |  | | | | |_) |  _|
	// | |__| |_| |  _ <| |___
	//  \____\___/|_| \_\_____|

	async onNight() {
		this.history.new('night');
		if (this.game.promptTracker) this.game.promptTracker.clear();
		
		// Thông báo màn đêm
		await this.game.sendMessage(`⚠️ Màn đêm buông xuống, đã đến lúc mọi người đi ngủ, hãy cẩn thận vì lũ sói rất tàn nhẫn`);

		// starting night
		const movementBefore = {};
		for (const gang of this.gangs) {
			movementBefore[gang.constructor.name] = (
				await gang.onNight(movementBefore)
			).flat();
			// .filter(movement => movement.value != null);
			// this.history.add(
			// 	gang.constructor.name,
			// 	await gang.onNight(this.history.last().data)
			// );
		}

		// night ending
		const listDeaths = [];
		// const {data} = this.history.last();
		for (const gang of this.gangs) {
			await gang.nightend(movementBefore[gang.constructor.name], listDeaths);
		}

		// Deduplicate deaths to prevent multiple notifications per player
		const uniqueDeaths = [];
		const deathMap = new Set();
		for (const d of listDeaths) {
			if (!deathMap.has(d.index)) {
				uniqueDeaths.push(d);
				deathMap.add(d.index);
			}
		}

		for (const death of uniqueDeaths) {
			const player = this.items[death.index];
			if (!player.died) await player.die(death);
		}

		// Xử lý biến thành Sói nếu bị nguyền
		for (const player of this.items) {
			if (player.isCursed && !player.died && player.party !== Party.WEREWOLF) {
				await this.game.migratePlayerToWerewolf(player);
				player.isCursed = false; // Reset flag sau khi đã chuyển
			}
		}
	}

	async onMorning() {
		this.history.new('morning');
		if (this.game.promptTracker) this.game.promptTracker.clear();
		const dies = [],
			reborns = [];
		const status = this.items.map(player => !player.died);
		for (let i = 0; i < status.length; i++) {
			if (this.ddAlive[i] != status[i]) {
				status[i] ? reborns.push(i) : dies.push(i);
			}
		}
		this.ddAlive = status;
		await new Promise(resolve => setTimeout(resolve, 5000));
		await this.game.sendMessage(
			'Trời đã sáng ☀️\n' +
				(dies.length > 0
					? `Đã hi sinh (${dies.length} người): ${dies
						.map(index => this.items[index].name)
						.join(', ')}\n`
					: 'Một đêm bình yên và không có ai chết\n') +
				(reborns.length > 0
					? `✨ Đã hồi sinh (${reborns.length} người): ${reborns
						.map(index => this.items[index].name)
						.join(', ')}\n`
					: '')
		);
		await this.game.sendStatus();
		await this.game.sendMessage(
			this.game.timing({
				message: '💬 Đã đến lúc thảo luận, hãy cùng tìm ra Sói!',
				time: this.game.timeout.DISCUSS
			})
		);
		await asyncWait(this.game.timeout.DISCUSS);
	}

	async onLynch() {
		this.history.new('lynch');
		if (this.game.promptTracker) this.game.promptTracker.clear();
		await this.game.sendMessage(
			this.game.timing({
				message: '⚠️ Đề cử treo cổ, hãy kiểm tra nhóm riêng để vote!',
				time: this.game.timeout.VoteLynch,
				left: false
			})
		);

		const alives = this.items.filter(player => !player.died);
		const votes = await Promise.all(
			alives.map(player => player.request(Ability.VoteLynch))
		);
		const filteredVotes = votes.filter(vote => vote.value != null);
		const resultsMap = {};

		for (const vote of filteredVotes) {
			const votedIndex = Number(vote.value) - 1;
			const roleName = (this.items[vote.index]).constructor.name;
			
			let weight = 1;
			if (roleName === 'Mayor') weight = 2;
			else if (roleName === 'Pacifist') weight = -1;

			if (resultsMap[votedIndex] === undefined) {
				resultsMap[votedIndex] = weight;
			} else {
				resultsMap[votedIndex] += weight;
			}
		}

		const voteChart = Object.keys(resultsMap).map(vIndex => ({
			index: Number(vIndex),
			amount: Math.max(0, resultsMap[vIndex]) // Phiếu tối thiểu là 0
		})).filter(v => v.amount > 0); // Chỉ tính những người có phiếu dương
		if (voteChart.length == 0) {
			await this.game.sendMessage('📌 Sẽ không có ai bị treo cổ trong hôm nay');
			await new Promise(resolve => setTimeout(resolve, 2000));
			return;
		}
		voteChart.sort((a, b) => b.amount - a.amount);

		let replyMsg = '📌 Sau đây là kết quả vote treo cổ: \n';
		for (let i = 0; i < voteChart.length; i++) {
			const vote = voteChart[i];
			if(vote.amount == -1) continue
			replyMsg += `${symbols[i + 1]}. ${this.items[vote.index].name}:  ${
				vote.amount
			}${
				i == 0 && (voteChart.length == 1 || voteChart[1].amount < vote.amount)
					? '💔'
					: ''
			}\n`;
		}
		await this.game.sendMessage(replyMsg);

		if (voteChart.length > 1 && voteChart[0].amount == voteChart[1].amount) {
			await this.game.sendMessage(
				'📌 Sẽ không có ai bị treo cổ trong hôm nay (huề)'
			);
		} else {
			const {index, amount} = voteChart[0];
			const percent = amount / votes.length;
			const player = this.items[index];
			if (percent >= 0.5) {
				await player.die(new Death(filteredVotes, player, DeathType.LYNCH));
				await this.game.sendMessage(
					`📌 Người chơi ${player.name} đã ${randomItem(FunnyDeaths)} 💀`
				);
				await asyncWait(1000);
				await this.game.sendStatus();
			} else {
				const need = Math.ceil(votes.length / 2) - amount;
				await this.game.sendMessage(
					`❎ Không đủ số lượng vote cho ${player.name} hiện tại: ${amount}, cần thêm: ${need} phiếu`
				);
			}
		}
		// Đã dọn dẹp thông báo màn đêm ở đây vì nó sẽ được onNight thông báo chính xác hơn
	}

	async startLoop(startIndex = 0) {
		for (const key in Gang) {
			const gang = new Gang[key]({world: this});
			if (gang.items.length > 0) this.gangs.push(gang);
		}

		// Khởi tạo trạng thái sống/chết ban đầu nếu chưa có
		if (!this.ddAlive || this.ddAlive.length === 0) {
			this.ddAlive = new Array(this.items.length).fill(true);
		}

		const tasks = [this.onNight, this.onMorning, this.onLynch];
		let indexTask = startIndex || 0;
		while (!this.isEnd) {
			this.currentPhaseIndex = indexTask;
			try {
				const gameSessionManager = require('../../../../utils/gameSessionManager');
				gameSessionManager.scheduleSave();
			} catch (_) {}

			console.log(`[MaSói Debug] Đang vào giai đoạn: ${tasks[indexTask].name}`);
			try {
				await tasks[indexTask].bind(this)();
				indexTask++;
				if (indexTask >= tasks.length) indexTask = 0;
			} catch (err) {
				console.log(err);
				this.game.sendMessage(
					`❎ Gặp lỗi trong quá trình xử lí game! Vui lòng xem console`
				);
			}
			const tmp = this.whoWin();
			if (tmp != -1) this.endGame(tmp);
		}

		let rep = 'Trò chơi kết thúc\n';

		if (this.winners.length == 0) {
			// force end
			rep += '📌 Không ai đã giành chiến thắng (buộc dừng)\n';
		} else {
			const parties = this.winners.map(player => player.party);
			const queryParty = parties[0];
			if (
				queryParty != Party.NEUTRAL &&
				parties.filter(party => party == queryParty).length == parties.length
			) {
				for (let partyName in Party) {
					if (queryParty != Party[partyName]) continue;
					rep += `Phe ${partyName} đã giành chiến thắng\n`;
					break;
				}
			} else {
				this.winners.map(player =>
					player.sendMessage(
						'📌 Chúc mừng, bạn đã dành chiến thắng!!\nĐừng quên giải thích với mọi người vì sao thắng nhé!'
					)
				);
				rep += `${this.winners
					.map(player => player.name)
					.join(', ')} đã giành chiến thắng\n`;
			}
		}
		const group = {};
		for (const player of this.items) {
			if (!group[player.constructor.name])
				group[player.constructor.name] = [player.name];
			else {
				group[player.constructor.name].push(player.name);
			}
		}
		let roleReveal = '';
		for (const role in group) {
			roleReveal += `${vietsub(role)}: ${group[role].join(', ')}\n`;
		}
		roleReveal = roleReveal
		rep +=
			'📌 Như chúng ta đã biết, vai trò của từng người là\n' + roleReveal;
		await this.game.sendMessage(rep);
		await global.gameManager.clean(this.game.threadID);
		await this.game.sendMessage('✅ Đã dọn dẹp trò chơi');
	}
	filterP() {
		const out = [];
		for (const player of this.items) {
			if (player.died) out.push(player);
		}
		return this.items.filter(e => e.died);
	}

	whoWin() {
		const winners = [];
		for (const player of this.items) {
			if (player.isWin() === true) winners.push(player);
		}
		return winners.length > 0 ? winners : -1;
	}

	endGame(winners = []) {
		if (this.isEnd) return;
		this.isEnd = true;
		this.winners = winners;
	}
};

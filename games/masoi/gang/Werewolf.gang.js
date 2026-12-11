const BiteAbility = require('../ability/Bite.ability');
const {DeathType} = require('../enum');
const {Death} = require('../type');
const Gang = require('./Gang');

module.exports = class Werewolf extends Gang {
	async onNight(movementBefore) {
		return [
			...(this.world.history.items.length == 1 && !this.world.game.isTest // đêm đầu không cắn (ngoại trừ khi Test)
				? []
				: await Promise.all(this.items.map(player => player.voteBite()))),
			...(await super.onNight(movementBefore))
		];
	}

	async nightend(movements, listDeaths) {
		const result = this.constructor.resultVoting(
			movements.filter(movement => movement.ability == BiteAbility),
			this.world.items.length
		);

		if (result.indexKill != -1)
			listDeaths.push(
				new Death(this, this.world.items[result.indexKill], DeathType.GANG)
			);
		return await super.nightend(movements, listDeaths);
	}

	static resultVoting(movements, playerAmount) {
		const markArray = new Array(playerAmount).fill(0);
		let max = 0;

		for (const movement of movements) {
			if (!movement.value) continue;
			const voteIndex = movement.value - 1;
			markArray[voteIndex]++;
			if (markArray[voteIndex] > max) {
				max = markArray[voteIndex];
			}
		}

		if (max === 0) return { markArray, indexKill: -1 };

		// Tìm tất cả các mục đạt số phiếu cao nhất (để xử lý hòa)
		const candidates = [];
		for (let i = 0; i < markArray.length; i++) {
			if (markArray[i] === max) {
				candidates.push(i);
			}
		}

		// Chọn ngẫu nhiên một người trong số những người có phiếu cao nhất
		const indexKill = candidates[Math.floor(Math.random() * candidates.length)];

		return {
			markArray,
			indexKill
		};
	}
};

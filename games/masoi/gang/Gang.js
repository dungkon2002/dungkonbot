const {DeathType} = require('../enum');
const {Death} = require('../type');

module.exports = class Gang {
	constructor({world} = {}) {
		this.world = world;
		this.items = world.items.filter(player => player.gang == this.constructor);
	}

	async onNight(movementBefore) {
		return await Promise.all(
			this.items.map(player => player.onNight(movementBefore))
		);
	}

	async nightend(movements, listDeaths) {
		// Xử lý từng movement một cách tuần tự để tránh tranh chấp khi sửa listDeaths (vd: Phù thủy cứu người)
		for (const movement of movements) {
			const player = this.world.items[movement.index];
			const result = await movement.ability.nightend(
				player,
				movement.checkerResult,
				listDeaths
			);
			
			const deaths = [].concat(result).filter(index => index !== null && index !== undefined);
			for (const victimIndex of deaths) {
				listDeaths.push(new Death(player, this.world.items[victimIndex], DeathType.P2P));
			}
		}

		// Gọi nightend của từng player (nếu có logic riêng không qua ability)
		for (const player of this.items) {
			const playerMovements = movements.filter(m => m.index == player.index);
			const result = await player.nightend(playerMovements, listDeaths);
			
			const deaths = [].concat(result).filter(index => index !== null && index !== undefined);
			for (const victimIndex of deaths) {
				listDeaths.push(new Death(player, this.world.items[victimIndex], DeathType.P2P));
			}
		}
	}

	async onMorning() {
		return await Promise.all(this.items.map(player => player.onMorning()));
	}
};

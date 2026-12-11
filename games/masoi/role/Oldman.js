const Werewolf = require('./Werewolf');
const Villager = require('./Villager');

module.exports = class Oldman extends Villager {
	constructor(options) {
		super({
			...options,
			...{}
		});
		this.dayPassed = 0;
	}

	async nightend() {
		const { Party } = require('../enum');
		const wwAmount = this.world.items.filter(
			player => player.party == Party.WEREWOLF
		).length;
		if (++this.dayPassed >= wwAmount + 1) {
			return this.index;
		}
	}
};

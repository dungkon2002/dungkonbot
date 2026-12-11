const Ability = require('../ability');
const Werewolf = require('./Werewolf');

module.exports = class Cursedwolf extends Werewolf {
	constructor(options) {
		super(options);
		this.hasCursed = false;
	}

	async onNight() {
		return [
			...(await super.onNight()),
			await this.request(Ability.Curse)
		];
	}
};

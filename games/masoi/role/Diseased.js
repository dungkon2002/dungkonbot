const {DeathType} = require('../enum');
const Villager = require('./Villager');

module.exports = class Diseased extends Villager {
	constructor(options) {
		super({
			...options,
			...{}
		});
	}

	async die(death) {
		await super.die(death);
		if (death.type == DeathType.GANG) {
			const { Party } = require('../enum');
			const werewolfs = this.world.items.filter(player => player.party == Party.WEREWOLF);
			for (const wolf of werewolfs) {
				wolf.Sick = true;
			}
			await this.sendMessage('Vì bạn là người bệnh nên con sói cắn bạn sẽ không thể cắn vào đêm tiếp theo!');
		}
	}
};

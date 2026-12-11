const Format = require('../format');
const Ability = require('./Ability');

module.exports = class Curse extends Ability {
	static question(player) {
		if (player.hasCursed) return null;
		return (
			'📌 [LẦN DUY NHẤT] Bạn muốn nguyền ai trong danh sách (Người bị nguyền sẽ trở thành Sói vào đêm tiếp theo):\n' +
			player.world.game.listPlayer({died: false}) +
			'\nNhắn "pass" để bỏ qua lượt nguyền đêm nay.'
		);
	}

	static check(player, value) {
		if (value.toLowerCase() == 'pass') return null;
		const index = player.format(
			value,
			Format.validIndex,
			Format.alive,
			Format.notSelf
		);
		player.sendMessage(
			`✅ Bạn đã chọn nguyền ${player.world.items[index].name}!`
		);
		return index;
	}

	static async nightend(player, index, listDeaths) {
		if (index == null) return;
		player.hasCursed = true;
		const target = player.world.items[index];
		// Target transforms into a wolf
		target.isCursed = true;
		await player.world.game.sendMessage('🌙 Một thế lực hắc ám vừa lan tỏa... Đã có một người bị nguyền!');
	}
};

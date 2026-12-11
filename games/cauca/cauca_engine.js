const fs = require('fs');
const path = require('path');

// Đường dẫn file data
const dataPath = path.join(__dirname, '..', '..', 'data', 'cauca_data.json');

// Khởi tạo data nếu chưa có
if (!fs.existsSync(dataPath)) {
    fs.writeFileSync(dataPath, JSON.stringify({}));
}

// Lưu trạng thái câu cá trong bộ nhớ tạm (Map) để chống spam và tính cooldown 15s
const fishingActive = new Map();
const lastFishTime = new Map();

// Hàm cộng EXP và xử lý Level Up
function gainExp(userState, amount) {
    userState.exp = (userState.exp || 0) + amount;
    const nextLevelExp = (userState.level || 1) * 100;
    let lvUp = false;
    while (userState.exp >= nextLevelExp) {
        userState.exp -= nextLevelExp;
        userState.level = (userState.level || 1) + 1;
        lvUp = true;
    }
    return lvUp;
}

function loadData() {
    try {
        return JSON.parse(fs.readFileSync(dataPath, 'utf-8'));
    } catch (e) {
        return {};
    }
}

function saveData(data) {
    try {
        for (const uid in data) {
            const u = data[uid];
            if (u && typeof u === 'object' && u.rod && u.rod.id) {
                if (!u.ownedRods) u.ownedRods = {};
                u.ownedRods[String(u.rod.id)] = u.rod;
            }
        }
    } catch (_) { }
    fs.writeFileSync(dataPath, JSON.stringify(data, null, 4));
}

// Danh sách các loài cá và sinh vật biển phong phú hơn (158 loài cơ bản)
const baseFish = [
    'Cá Chép', 'Cá Rô', 'Cá Trê', 'Cá Lóc', 'Cá Diếc', 'Cá Chim', 'Cá Mú', 'Cá Basa', 'Cá Tra', 'Cá Ngừ',
    'Cá Hồi', 'Cá Thu', 'Cá Đuối', 'Cá Mập', 'Cá Voi', 'Cá Heo', 'Cá Kiếm', 'Cá Mặt Trăng', 'Cá Tầm', 'Cá Koi',
    'Cá Vàng', 'Cá Trắm', 'Cá Bống', 'Cá Bảy Màu', 'Cá La Hán', 'Cá Đĩa', 'Cá Xiêm', 'Cá Mút Đá', 'Cá Cờ', 'Cá Nhám',
    'Cá Rồng', 'Cá Mực', 'Bạch Tuộc', 'Tôm Hùm', 'Cua Hoàng Đế', 'Cá Trình', 'Cá Chạch', 'Cá Mòi', 'Cá Nục',
    'Cá Bơn', 'Cá Khoai', 'Cá Phèn', 'Cá Mòi Cờ', 'Cá Trích', 'Cá Lăng', 'Cá Bò', 'Cá Liệt', 'Cá Bạc Má', 'Cá Hố',
    'Rùa Biển', 'Sứa Biển', 'Hải Cẩu', 'Sư Tử Biển', 'Hải Ly', 'Cua Đinh', 'Ba Ba', 'Cá Sấu', 'Cá Cơm',
    // 100 loài cá & sinh vật biển mới
    'Cá Hổ Tigerfish', 'Cá Piranha Răng Sắc', 'Cá Ngựa Biển', 'Cá Hề Nemo', 'Cá Bắp Nẻ Xanh Dory',
    'Cá Chuồn Bay', 'Cá Thần Tiên', 'Cá Mao Tiên', 'Cá Nóc Hòm', 'Cá Nóc Nhím',
    'Cá Lồng Đèn Biển Sâu', 'Cá Răng Nanh Biển Sâu', 'Cá Mập Đầu Búa', 'Cá Mập Trắng Lớn', 'Cá Mập Voi Khổng Lồ',
    'Cá Mập Hổ', 'Cá Mập Y Tá', 'Cá Mập Yêu Tinh Goblin', 'Cá Mập Greenland', 'Cá Đuối Ó Gai',
    'Cá Đuối Manta Khổng Lồ', 'Cá Đuối Điện', 'Cá Cương Thi Moray', 'Cá Chình Điện', 'Cá Chình Bồ Nông Gulper',
    'Cá Oarfish Rồng Biển', 'Cá Coelacanth Hóa Thạch', 'Cá Tầm Trắng Beluga', 'Cá Tầm Nga', 'Cá Hỏa Long Arapaima',
    'Cá Tai Tượng', 'Cá Hồng Vĩ Hổ Mèo', 'Cá Trê Cọp Đột Biến', 'Cá Trê Phi Khổng Lồ', 'Cá Chép Giòn',
    'Cá Trắm Đen Khổng Lồ', 'Cá Trắm Cỏ', 'Cá Mè Trắng', 'Cá Mè Hoa', 'Cá Dầm Xanh',
    'Cá Anh Vũ Quý Hiếm', 'Cá Lăng Nha', 'Cá Lăng Đuôi Đỏ', 'Cá Chiên Khổng Lồ', 'Cá Suối Cẩm Thạch',
    'Cá Hô Chúa Sông Mekong', 'Cá Vồ Cờ', 'Cá Vồ Đém', 'Cá Tra Dầu Mekong', 'Cá Bông Lau',
    'Cá Ngát Biển Gai Độc', 'Cá Kìm Bông', 'Cá Đối Mục', 'Cá Măng Biển', 'Cá Nhồng Biển Sát Thủ',
    'Cá Thu Bàng Khổng Lồ', 'Cá Thu Ngàng Wahoo', 'Cá Ngừ Vây Xanh Thái Bình Dương', 'Cá Ngừ Vây Vàng', 'Cá Ngừ Mắt To',
    'Cá Kiếm Lá Cờ Sailfish', 'Cá Marlin Đen Huyền Thoại', 'Cá Marlin Xanh', 'Cá Chẽm Barramundi', 'Cá Song Đỏ Hoàng Gia',
    'Cá Song Vua Vực Thẳm', 'Cá Mặt Quỷ Gai Độc', 'Cá Bò Hòm Chấm Đen', 'Cá Bò Da Gai Nhọn', 'Cá Bơn Lưỡi Ngựa Halibut',
    'Cá Tuyết Nam Cực', 'Cá Tuyết Đen Cực Phẩm', 'Cá Hồi Vua Chinook', 'Cá Hồi Coho Vàng', 'Cá Hồi Cầu Vồng',
    'Mực Nang Khổng Lồ', 'Mực Ống Đại Dương', 'Mực Ma Ma Cà Rồng', 'Mực Khổng Lồ Kraken', 'Mực Đom Đóm Phát Quang',
    'Bạch Tuộc Đốm Xanh Tử Thần', 'Bạch Tuộc Dumbo Đáy Biển', 'Bạch Tuộc Khổng Lồ Bắc Thái Bình Dương', 'Tôm Hùm Alaska Hoàng Đế', 'Tôm Tít Búa Đập San Hô',
    'Tôm Hùm Đất Đỏ', 'Cua Nhện Nhật Bản Khổng Lồ', 'Cua Pha Lê Biển Sâu', 'Cua Tuyết Bắc Băng Dương', 'Cua Dừa Trèo Cây',
    'Sam Biển Cổ Đại Huyết Xanh', 'Sứa Đèn Lồng Tử Thần', 'Sứa Bờm Sư Tử Khổng Lồ', 'Rùa Da Lưng Khổng Lồ', 'Rùa Đồi Mồi Quý Tộc',
    'Rắn Biển Gai Cực Độc', 'Kỳ Lân Biển Narwhal Ngà Dài', 'Cá Voi Sát Thủ Orca', 'Cá Voi Lưng Gù Khổng Lồ', 'Cá Voi Xanh Cực Đại'
];
const adjectives = [
    'Đỏ', 'Đen', 'Trắng', 'Vàng', 'Xanh', 'Khổng Lồ', 'Mini', 'Đột Biến', 'Ngũ Sắc', 'Hoàng Gia',
    'Bóng Đêm', 'Ánh Sáng', 'Thần Bí', 'Sọc', 'Đốm', 'Gai', 'Bọc Thép', 'Ma Thuật', 'Cổ Đại', 'Tiến Hóa'
];

const fishes = [];
for (let b of baseFish) {
    fishes.push({ name: b, type: 'normal' });
    for (let a of adjectives) {
        let isRare = ['Khổng Lồ', 'Đột Biến', 'Bóng Đêm', 'Ánh Sáng', 'Thần Bí', 'Cổ Đại', 'Ma Thuật', 'Tiến Hóa'].includes(a);
        fishes.push({ name: `${b} ${a}`, type: isRare ? 'rare' : 'normal' });
    }
}

// Danh sách Cần câu
const rods = [
    { id: '1', name: 'Cần Tre', price: 1000, maxDurability: 150, maxTension: 5, bigFishRate: 5 },
    { id: '2', name: 'Cần Gỗ', price: 50000, maxDurability: 200, maxTension: 15, bigFishRate: 15 },
    { id: '3', name: 'Cần Sắt', price: 250000, maxDurability: 300, maxTension: 40, bigFishRate: 30 },
    { id: '4', name: 'Cần Titanium', price: 1000000, maxDurability: 400, maxTension: 100, bigFishRate: 50 },
    { id: '5', name: 'Cần Carbon Siêu Cấp', price: 5000000, maxDurability: 500, maxTension: 300, bigFishRate: 80 },
    { id: '6', name: 'Cần Hợp Kim Pha Lê', price: 15000000, maxDurability: 600, maxTension: 800, bigFishRate: 120 },
    { id: '7', name: 'Cần Kim Cương Đen', price: 50000000, maxDurability: 700, maxTension: 2000, bigFishRate: 180 },
    { id: '8', name: 'Cần Long Vương Phẫn Nộ', price: 200000000, maxDurability: 800, maxTension: 6000, bigFishRate: 250 },
    { id: '9', name: 'Cần Vô Cực Vũ Trụ', price: 800000000, maxDurability: 900, maxTension: 20000, bigFishRate: 400 },
    { id: '10', name: 'Cần Thái Cực Âm Dương', price: 2500000000, maxDurability: 1000, maxTension: 50000, bigFishRate: 600 },
    { id: '11', name: 'Cần Hắc Ám Diệt Thế', price: 8000000000, maxDurability: 1150, maxTension: 120000, bigFishRate: 850 },
    { id: '12', name: 'Cần Thần Sấm Mjolnir', price: 20000000000, maxDurability: 1300, maxTension: 250000, bigFishRate: 1200 },
    { id: '13', name: 'Cần Hỏa Phượng Bất Tử', price: 50000000000, maxDurability: 1450, maxTension: 500000, bigFishRate: 1600 },
    { id: '14', name: 'Cần Hải Thần Poseidon', price: 120000000000, maxDurability: 1600, maxTension: 1000000, bigFishRate: 2100 },
    { id: '15', name: 'Cần Hư Không Vô Tận', price: 300000000000, maxDurability: 1750, maxTension: 2500000, bigFishRate: 2800 },
    { id: '16', name: 'Cần Hỗn Nguyên Thiên Đạo', price: 700000000000, maxDurability: 1900, maxTension: 5000000, bigFishRate: 3600 },
    { id: '17', name: 'Cần Thời Gian Chronos', price: 1500000000000, maxDurability: 2100, maxTension: 10000000, bigFishRate: 4600 },
    { id: '18', name: 'Cần Tinh Tú Thượng Cổ', price: 3500000000000, maxDurability: 2300, maxTension: 25000000, bigFishRate: 5800 },
    { id: '19', name: 'Cần Sáng Thế Chí Tôn', price: 8000000000000, maxDurability: 2500, maxTension: 60000000, bigFishRate: 7500 }
];

const rodIcons = {
    '1': '🎋', '2': '🪵', '3': '⛓️', '4': '⚙️', '5': '🏎️',
    '6': '🔮', '7': '💎', '8': '🐉', '9': '🌌', '10': '☯️',
    '11': '🌑', '12': '⚡', '13': '🔥', '14': '🔱', '15': '🕳️',
    '16': '📜', '17': '⏳', '18': '🌠', '19': '👑'
};

// ========================================================
// KHO 30 VẬT PHẨM NGUYÊN LIỆU ĐẠI DƯƠNG (DÙNG ĐỂ CHẾ TẠO CẦN ẨN)
// ========================================================
const materialDb = [
    { id: 'vp1', name: 'Gỗ Trầm Cổ Thụ', icon: '🪵', desc: 'Gỗ nghìn năm hấp thụ linh khí biển sâu', minZone: 1 },
    { id: 'vp2', name: 'Tơ Nhện Hư Không', icon: '🕸️', desc: 'Sợi cước vô hình dẻo dai tuyệt đối', minZone: 1 },
    { id: 'vp3', name: 'Lưỡi Câu Hắc Kim', icon: '🪝', desc: 'Rèn từ kim loại đen ngàn năm không gỉ', minZone: 2 },
    { id: 'vp4', name: 'Vảy Rồng Vực Thẳm', icon: '🐉', desc: 'Lớp giáp rồng biển cứng hơn kim cương', minZone: 2 },
    { id: 'vp5', name: 'Mắt Quái Vật Kraken', icon: '👁️', desc: 'Phát sáng nhìn thấu đáy đại dương', minZone: 3 },
    { id: 'vp6', name: 'Ngọc Trai Đen Ngàn Năm', icon: '🦪', desc: 'Hấp thụ tinh hoa ánh trăng đáy biển', minZone: 3 },
    { id: 'vp7', name: 'Mảnh Thiên Thạch Rơi', icon: '☄️', desc: 'Mảnh đá vũ trụ rơi xuống đáy đại dương', minZone: 4 },
    { id: 'vp8', name: 'Tinh Hoa Biển Chết', icon: '🧪', desc: 'Chất lỏng huyền bí tăng cường độ bền', minZone: 4 },
    { id: 'vp9', name: 'Huyết San Hô Cổ Đại', icon: '🪸', desc: 'San hô đỏ hóa thạch hàng triệu năm', minZone: 5 },
    { id: 'vp10', name: 'Xương Cá Voi Bất Diệt', icon: '🦴', desc: 'Bộ khung xương thủy quái khổng lồ', minZone: 5 },
    { id: 'vp11', name: 'Lông Vũ Hải Thần', icon: '🪶', desc: 'Thần vật trôi dạt từ cung điện Poseidon', minZone: 6 },
    { id: 'vp12', name: 'Linh Hồn Đáy Biển', icon: '👻', desc: 'Tàn thức của những sinh vật đại dương cổ', minZone: 6 },
    { id: 'vp13', name: 'Lõi Lửa Tartarus', icon: '🔥', desc: 'Khoáng thạch núi lửa ngầm rực cháy vĩnh cửu', minZone: 7 },
    { id: 'vp14', name: 'Pha Lê Bắc Cực', icon: '❄️', desc: 'Khối băng ngưng tụ không bao giờ tan', minZone: 7 },
    { id: 'vp15', name: 'Kim Cương Biển Sâu', icon: '💎', desc: 'Kim cương xanh kết tinh dưới áp suất cực đại', minZone: 8 },
    { id: 'vp16', name: 'Nanh Rắn Biển Cực Độc', icon: '🐍', desc: 'Hàm răng hóa thạch của mãng xà biển sâu', minZone: 8 },
    { id: 'vp17', name: 'Nước Mắt Nàng Tiên Cá', icon: '💧', desc: 'Giọt lệ kết tinh mang lại may mắn tối thượng', minZone: 9 },
    { id: 'vp18', name: 'Bụi Sao Ngân Hà', icon: '🌠', desc: 'Bụi tinh tú lắng đọng ngàn năm', minZone: 9 },
    { id: 'vp19', name: 'Râu Rồng Thượng Cổ', icon: '🐲', desc: 'Dây dẫn linh lực mạnh mẽ nhất', minZone: 10 },
    { id: 'vp20', name: 'Đá Thái Dương Đáy Biển', icon: '☀️', desc: 'Tỏa nhiệt lượng ấm áp giữa vực sâu', minZone: 10 },
    { id: 'vp21', name: 'Huyết Tinh Hồng Mông', icon: '🩸', desc: 'Huyết mạch từ thời hỗn mang khai thiên', minZone: 11 },
    { id: 'vp22', name: 'Ấn Ký Hỗn Độn', icon: '🌀', desc: 'Phù văn thần bí phong ấn sức mạnh vô song', minZone: 12 },
    { id: 'vp23', name: 'Trái Tim Biển Sâu', icon: '💙', desc: 'Lõi năng lượng đập liên hồi của đại dương', minZone: 13 },
    { id: 'vp24', name: 'Tinh Thể Thời Không', icon: '⏳', desc: 'Mảnh vỡ bóp méo thời gian', minZone: 14 },
    { id: 'vp25', name: 'Thần Thạch Sáng Thế', icon: '👑', desc: 'Đá thần ban phát năng lực tối thượng', minZone: 15 },
    { id: 'vp26', name: 'Lôi Thần Thạch', icon: '⚡', desc: 'Đá tích tụ điện tích sấm sét đại dương', minZone: 16 },
    { id: 'vp27', name: 'Mảnh Hư Vô Tối Thượng', icon: '🌌', desc: 'Mảnh không gian hút cạn mọi ánh sáng', minZone: 17 },
    { id: 'vp28', name: 'Rong Biển Trường Sinh', icon: '🌿', desc: 'Loại thảo dược đáy biển ngàn năm không úa', minZone: 18 },
    { id: 'vp29', name: 'Mảnh Vỡ Đinh Ba Thần', icon: '🔱', desc: 'Mảnh vũ khí huyền thoại trôi dạt', minZone: 19 },
    { id: 'vp30', name: 'Ngọc Hồn Vạn Giới', icon: '🔮', desc: 'Hòn ngọc hội tụ linh khí của muôn loài', minZone: 20 }
];

// ========================================================
// KHO 25 CẦN CÂU ẨN / BÍ TRUYỀN (CHẾ TẠO TỪ NGUYÊN LIỆU)
// ========================================================
const secretRodsDb = [
    {
        id: 's1',
        secretName: '[Cần Ẩn #1] ???',
        name: 'Cần Cổ Ngân U Minh',
        icon: '🎋',
        cost: 50000000,
        maxDurability: 2200,
        maxTension: 20000000,
        bigFishRate: 5000,
        maxCharmSlots: 6,
        perkDesc: '🌟 Mở rộng 6 khe Charm • 🛡️ Giảm 15% hao mòn độ bền',
        materials: [
            { id: 'vp1', count: 5 }, { id: 'vp2', count: 4 }, { id: 'vp3', count: 3 },
            { id: 'vp6', count: 3 }, { id: 'vp8', count: 4 }, { id: 'vp9', count: 3 }, { id: 'vp12', count: 3 }
        ]
    },
    {
        id: 's2',
        secretName: '[Cần Ẩn #2] ???',
        name: 'Cần Lôi Thần Ngự Phong',
        icon: '⚡',
        cost: 100000000,
        maxDurability: 2300,
        maxTension: 30000000,
        bigFishRate: 5500,
        maxCharmSlots: 6,
        perkDesc: '⚡ Tốc độ giật cá siêu tốc • 🎣 +10% tỷ lệ bắt cá hiếm',
        materials: [
            { id: 'vp1', count: 6 }, { id: 'vp3', count: 5 }, { id: 'vp4', count: 4 },
            { id: 'vp5', count: 3 }, { id: 'vp10', count: 4 }, { id: 'vp14', count: 3 }, { id: 'vp26', count: 3 }
        ]
    },
    {
        id: 's3',
        secretName: '[Cần Ẩn #3] ???',
        name: 'Cần Ma Kiếm Vực Sâu',
        icon: '🗡️',
        cost: 200000000,
        maxDurability: 2400,
        maxTension: 45000000,
        bigFishRate: 6000,
        maxCharmSlots: 6,
        perkDesc: '🛡️ Khắc chế đứt cước: giảm 20% đứt dây • 🐟 Tăng 10% trọng lượng cá',
        materials: [
            { id: 'vp2', count: 6 }, { id: 'vp4', count: 5 }, { id: 'vp5', count: 5 },
            { id: 'vp7', count: 4 }, { id: 'vp9', count: 4 }, { id: 'vp12', count: 4 }, { id: 'vp16', count: 3 }
        ]
    },
    {
        id: 's4',
        secretName: '[Cần Ẩn #4] ???',
        name: 'Cần Băng Tinh Bắc Hải',
        icon: '❄️',
        cost: 350000000,
        maxDurability: 2500,
        maxTension: 60000000,
        bigFishRate: 6500,
        maxCharmSlots: 6,
        perkDesc: '❄️ Đóng băng áp lực: giảm 25% nguy cơ giật gãy cần',
        materials: [
            { id: 'vp1', count: 7 }, { id: 'vp6', count: 6 }, { id: 'vp8', count: 5 },
            { id: 'vp10', count: 5 }, { id: 'vp14', count: 6 }, { id: 'vp15', count: 4 }, { id: 'vp17', count: 3 }
        ]
    },
    {
        id: 's5',
        secretName: '[Cần Ẩn #5] ???',
        name: 'Cần Xích Hỏa Diễm Ma',
        icon: '🔥',
        cost: 600000000,
        maxDurability: 2600,
        maxTension: 80000000,
        bigFishRate: 7000,
        maxCharmSlots: 6,
        perkDesc: '🔥 Thiêu đốt may mắn: Tăng 20% giá trị bán cá',
        materials: [
            { id: 'vp3', count: 6 }, { id: 'vp4', count: 6 }, { id: 'vp7', count: 5 },
            { id: 'vp9', count: 5 }, { id: 'vp13', count: 6 }, { id: 'vp16', count: 4 }, { id: 'vp20', count: 3 }
        ]
    },
    {
        id: 's6',
        secretName: '[Cần Ẩn #6] ???',
        name: 'Cần Thủy Quái Kraken',
        icon: '🦑',
        cost: 1000000000,
        maxDurability: 2700,
        maxTension: 100000000,
        bigFishRate: 7600,
        maxCharmSlots: 6,
        perkDesc: '🦑 Xúc tu quái vật: 15% tỷ lệ giật dính 2 con cá cùng lúc',
        materials: [
            { id: 'vp2', count: 7 }, { id: 'vp5', count: 7 }, { id: 'vp8', count: 6 },
            { id: 'vp10', count: 6 }, { id: 'vp11', count: 4 }, { id: 'vp12', count: 5 }, { id: 'vp23', count: 3 }
        ]
    },
    {
        id: 's7',
        secretName: '[Cần Ẩn #7] ???',
        name: 'Cần Kim Cương Huyễn Ảnh',
        icon: '💎',
        cost: 2000000000,
        maxDurability: 2800,
        maxTension: 130000000,
        bigFishRate: 8200,
        maxCharmSlots: 6,
        perkDesc: '💎 Độ bền vĩnh hằng: Mỗi lần câu chỉ mất 5 độ bền (thay vì 10)',
        materials: [
            { id: 'vp3', count: 7 }, { id: 'vp6', count: 7 }, { id: 'vp7', count: 6 },
            { id: 'vp14', count: 6 }, { id: 'vp15', count: 6 }, { id: 'vp17', count: 5 }, { id: 'vp18', count: 4 }
        ]
    },
    {
        id: 's8',
        secretName: '[Cần Ẩn #8] ???',
        name: 'Cần Dạ Quang Tiên Cá',
        icon: '🧜‍♀️',
        cost: 3500000000,
        maxDurability: 2900,
        maxTension: 160000000,
        bigFishRate: 8800,
        maxCharmSlots: 6,
        perkDesc: '💧 Tiên linh chúc phúc: +25% EXP khi câu và nhận thêm tiền',
        materials: [
            { id: 'vp1', count: 8 }, { id: 'vp2', count: 8 }, { id: 'vp6', count: 8 },
            { id: 'vp11', count: 6 }, { id: 'vp12', count: 6 }, { id: 'vp17', count: 6 }, { id: 'vp28', count: 4 }
        ]
    },
    {
        id: 's9',
        secretName: '[Cần Ẩn #9] ???',
        name: 'Cần Thái Cổ Long Vương',
        icon: '🐉',
        cost: 5000000000,
        maxDurability: 3000,
        maxTension: 200000000,
        bigFishRate: 9500,
        maxCharmSlots: 7,
        perkDesc: '🌟 Mở rộng 7 khe Charm • 🐉 Uy áp rồng thần: +30% tỷ lệ bắt cá to',
        materials: [
            { id: 'vp4', count: 8 }, { id: 'vp5', count: 7 }, { id: 'vp9', count: 7 },
            { id: 'vp10', count: 7 }, { id: 'vp16', count: 6 }, { id: 'vp19', count: 5 },
            { id: 'vp20', count: 4 }, { id: 'vp23', count: 4 }
        ]
    },
    {
        id: 's10',
        secretName: '[Cần Ẩn #10] ???',
        name: 'Cần Hải Thần Đinh Ba',
        icon: '🔱',
        cost: 8000000000,
        maxDurability: 3100,
        maxTension: 250000000,
        bigFishRate: 10500,
        maxCharmSlots: 7,
        perkDesc: '🔱 Quyền năng biển cả: Miễn nhiễm hoàn toàn đứt dây khi cá quá tải dưới 20%',
        materials: [
            { id: 'vp3', count: 8 }, { id: 'vp7', count: 8 }, { id: 'vp11', count: 8 },
            { id: 'vp15', count: 7 }, { id: 'vp17', count: 7 }, { id: 'vp23', count: 6 },
            { id: 'vp26', count: 5 }, { id: 'vp29', count: 5 }
        ]
    },
    {
        id: 's11',
        secretName: '[Cần Ẩn #11] ???',
        name: 'Cần Hư Không Trảm Ma',
        icon: '🌌',
        cost: 12000000000,
        maxDurability: 3200,
        maxTension: 320000000,
        bigFishRate: 11500,
        maxCharmSlots: 7,
        perkDesc: '🌌 Hư không xé rách: 20% tỷ lệ câu được 2 con cá cùng lúc',
        materials: [
            { id: 'vp2', count: 9 }, { id: 'vp7', count: 9 }, { id: 'vp12', count: 8 },
            { id: 'vp18', count: 7 }, { id: 'vp22', count: 6 }, { id: 'vp24', count: 5 },
            { id: 'vp26', count: 6 }, { id: 'vp27', count: 5 }
        ]
    },
    {
        id: 's12',
        secretName: '[Cần Ẩn #12] ???',
        name: 'Cần Huyết Ma Thượng Cổ',
        icon: '🩸',
        cost: 18000000000,
        maxDurability: 3300,
        maxTension: 400000000,
        bigFishRate: 12500,
        maxCharmSlots: 7,
        perkDesc: '🩸 Huyết mạch cuồng bạo: Cá cắn câu nặng thêm 25%',
        materials: [
            { id: 'vp4', count: 9 }, { id: 'vp9', count: 9 }, { id: 'vp13', count: 8 },
            { id: 'vp16', count: 8 }, { id: 'vp19', count: 7 }, { id: 'vp21', count: 6 },
            { id: 'vp22', count: 6 }, { id: 'vp28', count: 5 }
        ]
    },
    {
        id: 's13',
        secretName: '[Cần Ẩn #13] ???',
        name: 'Cần Tinh Vân Vô Cực',
        icon: '🌠',
        cost: 25000000000,
        maxDurability: 3400,
        maxTension: 500000000,
        bigFishRate: 13500,
        maxCharmSlots: 7,
        perkDesc: '🌠 Ánh sáng tinh vân: Tăng 35% tỷ lệ rơi nguyên liệu khi câu cá',
        materials: [
            { id: 'vp5', count: 9 }, { id: 'vp8', count: 9 }, { id: 'vp14', count: 8 },
            { id: 'vp15', count: 8 }, { id: 'vp18', count: 8 }, { id: 'vp20', count: 7 },
            { id: 'vp24', count: 6 }, { id: 'vp27', count: 6 }
        ]
    },
    {
        id: 's14',
        secretName: '[Cần Ẩn #14] ???',
        name: 'Cần Thái Dương Phẫn Nộ',
        icon: '☀️',
        cost: 35000000000,
        maxDurability: 3500,
        maxTension: 650000000,
        bigFishRate: 14500,
        maxCharmSlots: 7,
        perkDesc: '☀️ Nhiệt lượng thiêu đốt: Bán cá được thêm 30% giá trị',
        materials: [
            { id: 'vp1', count: 10 }, { id: 'vp7', count: 9 }, { id: 'vp10', count: 9 },
            { id: 'vp13', count: 9 }, { id: 'vp19', count: 8 }, { id: 'vp20', count: 8 },
            { id: 'vp25', count: 6 }, { id: 'vp28', count: 6 }
        ]
    },
    {
        id: 's15',
        secretName: '[Cần Ẩn #15] ???',
        name: 'Cần Hắc Ám Diệt Hồn',
        icon: '🌑',
        cost: 50000000000,
        maxDurability: 3600,
        maxTension: 800000000,
        bigFishRate: 16000,
        maxCharmSlots: 7,
        perkDesc: '🌑 Hắc ám bất diệt: Tự động phục hồi 1 ít độ bền sau mỗi lần câu',
        materials: [
            { id: 'vp2', count: 10 }, { id: 'vp3', count: 10 }, { id: 'vp6', count: 9 },
            { id: 'vp12', count: 9 }, { id: 'vp16', count: 9 }, { id: 'vp21', count: 7 },
            { id: 'vp22', count: 7 }, { id: 'vp27', count: 7 }
        ]
    },
    {
        id: 's16',
        secretName: '[Cần Ẩn #16] ???',
        name: 'Cần Lôi Đình Vạn Tiễn',
        icon: '⚡',
        cost: 70000000000,
        maxDurability: 3700,
        maxTension: 1000000000,
        bigFishRate: 17500,
        maxCharmSlots: 7,
        perkDesc: '⚡ Sấm chớp ngưng đọng: Giảm 40% thời gian chờ cá cắn câu',
        materials: [
            { id: 'vp4', count: 10 }, { id: 'vp7', count: 10 }, { id: 'vp11', count: 9 },
            { id: 'vp14', count: 9 }, { id: 'vp18', count: 8 }, { id: 'vp23', count: 8 },
            { id: 'vp26', count: 8 }, { id: 'vp29', count: 7 }
        ]
    },
    {
        id: 's17',
        secretName: '[Cần Ẩn #17] ???',
        name: 'Cần Thời Gian Chronos Cổ',
        icon: '⏳',
        cost: 100000000000,
        maxDurability: 3800,
        maxTension: 1300000000,
        bigFishRate: 19000,
        maxCharmSlots: 7,
        perkDesc: '⏳ Dòng thời gian xoay chuyển: 25% tỷ lệ nhân đôi sản lượng cá',
        materials: [
            { id: 'vp5', count: 11 }, { id: 'vp8', count: 10 }, { id: 'vp10', count: 10 },
            { id: 'vp15', count: 9 }, { id: 'vp17', count: 9 }, { id: 'vp21', count: 8 },
            { id: 'vp24', count: 8 }, { id: 'vp30', count: 7 }
        ]
    },
    {
        id: 's18',
        secretName: '[Cần Ẩn #18] ???',
        name: 'Cần Trường Sinh Bất Tử',
        icon: '🌿',
        cost: 150000000000,
        maxDurability: 3900,
        maxTension: 1700000000,
        bigFishRate: 21000,
        maxCharmSlots: 7,
        perkDesc: '🌿 Trường sinh chi lực: Không bao giờ bị gãy cần (giảm 90% đứt dây)',
        materials: [
            { id: 'vp1', count: 11 }, { id: 'vp6', count: 11 }, { id: 'vp9', count: 10 },
            { id: 'vp11', count: 10 }, { id: 'vp19', count: 9 }, { id: 'vp20', count: 9 },
            { id: 'vp25', count: 8 }, { id: 'vp28', count: 8 }
        ]
    },
    {
        id: 's19',
        secretName: '[Cần Ẩn #19] ???',
        name: 'Cần Hồng Mông Khai Thiên',
        icon: '🌀',
        cost: 220000000000,
        maxDurability: 4000,
        maxTension: 2200000000,
        bigFishRate: 23000,
        maxCharmSlots: 8,
        perkDesc: '🌟 Mở rộng 8 KHE CHARM • 🌀 Khai thiên tích địa: +50% trọng lượng cá',
        materials: [
            { id: 'vp2', count: 11 }, { id: 'vp4', count: 11 }, { id: 'vp8', count: 10 },
            { id: 'vp13', count: 10 }, { id: 'vp18', count: 10 }, { id: 'vp21', count: 9 },
            { id: 'vp22', count: 9 }, { id: 'vp27', count: 8 }
        ]
    },
    {
        id: 's20',
        secretName: '[Cần Ẩn #20] ???',
        name: 'Cần Hỗn Độn Đạo Tổ',
        icon: '☯️',
        cost: 320000000000,
        maxDurability: 4100,
        maxTension: 2800000000,
        bigFishRate: 25000,
        maxCharmSlots: 8,
        perkDesc: '☯️ Hỗn độn vô cực: 30% tỷ lệ bắt được cá Hiếm đột biến',
        materials: [
            { id: 'vp3', count: 12 }, { id: 'vp7', count: 11 }, { id: 'vp12', count: 11 },
            { id: 'vp15', count: 10 }, { id: 'vp19', count: 10 }, { id: 'vp22', count: 10 },
            { id: 'vp23', count: 9 }, { id: 'vp26', count: 9 }, { id: 'vp30', count: 8 }
        ]
    },
    {
        id: 's21',
        secretName: '[Cần Ẩn #21] ???',
        name: 'Cần Cửu Long Quy Nhất',
        icon: '🐲',
        cost: 450000000000,
        maxDurability: 4200,
        maxTension: 3500000000,
        bigFishRate: 28000,
        maxCharmSlots: 8,
        perkDesc: '🐲 Cửu long hộ thể: Giảm 50% nguy cơ đứt dây • +40% EXP kinh nghiệm',
        materials: [
            { id: 'vp4', count: 12 }, { id: 'vp5', count: 12 }, { id: 'vp9', count: 11 },
            { id: 'vp10', count: 11 }, { id: 'vp16', count: 11 }, { id: 'vp19', count: 11 },
            { id: 'vp21', count: 10 }, { id: 'vp25', count: 9 }, { id: 'vp29', count: 9 }
        ]
    },
    {
        id: 's22',
        secretName: '[Cần Ẩn #22] ???',
        name: 'Cần Hư Vô Tịch Diệt',
        icon: '🕳️',
        cost: 650000000000,
        maxDurability: 4300,
        maxTension: 4500000000,
        bigFishRate: 31000,
        maxCharmSlots: 8,
        perkDesc: '🕳️ Hút cạn biển sâu: 30% giật 2 con cá cùng lúc • Tăng 50% giá cá',
        materials: [
            { id: 'vp2', count: 12 }, { id: 'vp6', count: 12 }, { id: 'vp8', count: 11 },
            { id: 'vp14', count: 11 }, { id: 'vp17', count: 11 }, { id: 'vp22', count: 10 },
            { id: 'vp24', count: 10 }, { id: 'vp27', count: 10 }, { id: 'vp30', count: 9 }
        ]
    },
    {
        id: 's23',
        secretName: '[Cần Ẩn #23] ???',
        name: 'Cần Thiên Đạo Chí Cao',
        icon: '📜',
        cost: 900000000000,
        maxDurability: 4400,
        maxTension: 6000000000,
        bigFishRate: 35000,
        maxCharmSlots: 8,
        perkDesc: '📜 Thiên Đạo gia trì: Mỗi lần câu có 50% tỉ lệ rơi thêm nguyên liệu x2',
        materials: [
            { id: 'vp1', count: 13 }, { id: 'vp7', count: 12 }, { id: 'vp11', count: 12 },
            { id: 'vp13', count: 12 }, { id: 'vp18', count: 11 }, { id: 'vp20', count: 11 },
            { id: 'vp23', count: 11 }, { id: 'vp25', count: 10 }, { id: 'vp28', count: 10 }
        ]
    },
    {
        id: 's24',
        secretName: '[Cần Ẩn #24] ???',
        name: 'Cần Sáng Thế Thần Đạo',
        icon: '👑',
        cost: 1300000000000,
        maxDurability: 4500,
        maxTension: 8000000000,
        bigFishRate: 40000,
        maxCharmSlots: 8,
        perkDesc: '👑 Sáng thế thần uy: Cá nặng gấp đôi • Bất hoại 100% khi câu',
        materials: [
            { id: 'vp3', count: 13 }, { id: 'vp4', count: 13 }, { id: 'vp10', count: 12 },
            { id: 'vp12', count: 12 }, { id: 'vp15', count: 12 }, { id: 'vp19', count: 11 },
            { id: 'vp21', count: 11 }, { id: 'vp24', count: 11 }, { id: 'vp26', count: 11 }, { id: 'vp29', count: 10 }
        ]
    },
    {
        id: 's25',
        secretName: '[Cần Ẩn #25] ???',
        name: 'Cần Vạn Giới Vô Địch Tối Thượng',
        icon: '✨',
        cost: 2000000000000,
        maxDurability: 5000,
        maxTension: 12000000000,
        bigFishRate: 50000,
        maxCharmSlots: 8,
        perkDesc: '✨ VẠN GIỚI VÔ ĐỊCH: Đỉnh cao câu cá! 8 khe Charm • 40% câu kép cá • Rơi x2 nguyên liệu • Bất hoại!',
        materials: [
            { id: 'vp5', count: 13 }, { id: 'vp8', count: 13 }, { id: 'vp14', count: 13 },
            { id: 'vp17', count: 13 }, { id: 'vp20', count: 12 }, { id: 'vp22', count: 12 },
            { id: 'vp25', count: 12 }, { id: 'vp27', count: 12 }, { id: 'vp28', count: 12 }, { id: 'vp30', count: 12 }
        ]
    }
];

// Helper tìm kiếm thông tin Cần câu (Cần thường hoặc Cần ẩn)
function getRodInfo(id) {
    if (!id) return null;
    const sid = String(id);
    return rods.find(r => r.id === sid) || secretRodsDb.find(r => r.id === sid) || null;
}

// Helper lấy toàn bộ danh sách cần câu trong hệ thống
function getAllRods() {
    return [...rods, ...secretRodsDb];
}

// Helper lấy icon cần câu
function getRodIcon(id) {
    if (!id) return '🎣';
    const sid = String(id);
    const sRod = secretRodsDb.find(r => r.id === sid);
    if (sRod) return sRod.icon || '✨';
    return rodIcons[sid] || '🎣';
}


// Khu vực câu
const zones = [
    { id: '1', name: 'Ao Làng', fishWeightMultiplier: 1, breakChanceMod: 0.5, rareRate: 5, minLevel: 1 },
    { id: '2', name: 'Sông Lớn', fishWeightMultiplier: 3, breakChanceMod: 1, rareRate: 10, minLevel: 5 },
    { id: '3', name: 'Bãi Biển', fishWeightMultiplier: 8, breakChanceMod: 1.5, rareRate: 15, minLevel: 10 },
    { id: '4', name: 'Vực Sâu Đại Dương', fishWeightMultiplier: 20, breakChanceMod: 2, rareRate: 20, minLevel: 20 },
    { id: '5', name: 'Rạn San Hô Cổ Đại', fishWeightMultiplier: 50, breakChanceMod: 3, rareRate: 25, minLevel: 30 },
    { id: '6', name: 'Đảo Núi Lửa', fishWeightMultiplier: 120, breakChanceMod: 4.5, rareRate: 30, minLevel: 50 },
    { id: '7', name: 'Đầm Lầy Chết', fishWeightMultiplier: 300, breakChanceMod: 7, rareRate: 35, minLevel: 100 },
    { id: '8', name: 'Hố Đen Đại Dương', fishWeightMultiplier: 800, breakChanceMod: 11, rareRate: 40, minLevel: 150 },
    { id: '9', name: 'Giang Hồ Tông', fishWeightMultiplier: 2000, breakChanceMod: 17, rareRate: 45, minLevel: 200 },
    { id: '10', name: 'Thiên Đường Thượng Cổ', fishWeightMultiplier: 5000, breakChanceMod: 25, rareRate: 55, minLevel: 250 },
    { id: '11', name: 'Vực Thẳm Mariana Bí Ẩn', fishWeightMultiplier: 12000, breakChanceMod: 35, rareRate: 60, minLevel: 320 },
    { id: '12', name: 'Bắc Băng Dương Băng Giá', fishWeightMultiplier: 28000, breakChanceMod: 48, rareRate: 65, minLevel: 400 },
    { id: '13', name: 'Tam Giác Quỷ Bermuda', fishWeightMultiplier: 65000, breakChanceMod: 65, rareRate: 70, minLevel: 500 },
    { id: '14', name: 'Vương Quốc Atlantis Chìm Sâu', fishWeightMultiplier: 150000, breakChanceMod: 85, rareRate: 75, minLevel: 650 },
    { id: '15', name: 'Biển Lửa Địa Ngục Tartarus', fishWeightMultiplier: 350000, breakChanceMod: 110, rareRate: 80, minLevel: 800 },
    { id: '16', name: 'Dải Ngân Hà Sao Băng', fishWeightMultiplier: 800000, breakChanceMod: 145, rareRate: 85, minLevel: 1000 },
    { id: '17', name: 'Vùng Đất Hư Không Vô Định', fishWeightMultiplier: 1800000, breakChanceMod: 190, rareRate: 88, minLevel: 1250 },
    { id: '18', name: 'Hồng Mông Nguyên Thủy', fishWeightMultiplier: 4000000, breakChanceMod: 250, rareRate: 92, minLevel: 1500 },
    { id: '19', name: 'Hỗn Độn Tinh Không', fishWeightMultiplier: 9000000, breakChanceMod: 320, rareRate: 95, minLevel: 1800 },
    { id: '20', name: 'Cảnh Giới Sáng Thế Thần Đạo', fishWeightMultiplier: 20000000, breakChanceMod: 400, rareRate: 98, minLevel: 2200 }
];

// Danh sách Charm
const charmDb = [
    { id: 'c1', name: 'Charm Gỗ (Thường)', rarity: 'Thường', bonusBigFish: 2, bonusBreakReduce: 0 },
    { id: 'c2', name: 'Charm Bạc (Trung Bình)', rarity: 'Trung Bình', bonusBigFish: 5, bonusBreakReduce: 1 },
    { id: 'c3', name: 'Charm Vàng (Hiếm)', rarity: 'Hiếm', bonusBigFish: 10, bonusBreakReduce: 2 },
    { id: 'c4', name: 'Charm Kim Cương (Cực Hiếm)', rarity: 'Cực Hiếm', bonusBigFish: 20, bonusBreakReduce: 5 },
    { id: 'c5', name: 'Charm Pha Lê (Huyền Thoại)', rarity: 'Huyền Thoại', bonusBigFish: 35, bonusBreakReduce: 8 },
    { id: 'c6', name: 'Charm Ngọc Bích (Thần Thoại)', rarity: 'Thần Thoại', bonusBigFish: 55, bonusBreakReduce: 12 },
    { id: 'c7', name: 'Charm Tinh Vân (Vô Song)', rarity: 'Vô Song', bonusBigFish: 80, bonusBreakReduce: 18 },
    { id: 'c8', name: 'Charm Hỗn Mang (Tối Thượng)', rarity: 'Tối Thượng', bonusBigFish: 120, bonusBreakReduce: 25 },
    { id: 'c9', name: 'Charm Long Hồn (Thánh Vật)', rarity: 'Thánh Vật', bonusBigFish: 170, bonusBreakReduce: 30 },
    { id: 'c10', name: 'Charm Hư Không (Viễn Cổ)', rarity: 'Viễn Cổ', bonusBigFish: 230, bonusBreakReduce: 35 },
    { id: 'c11', name: 'Charm Thái Cực (Hồng Mông)', rarity: 'Hồng Mông', bonusBigFish: 300, bonusBreakReduce: 40 },
    { id: 'c12', name: 'Charm Thiên Đạo (Chí Tôn)', rarity: 'Chí Tôn', bonusBigFish: 380, bonusBreakReduce: 45 },
    { id: 'c13', name: 'Charm Thời Không (Bất Diệt)', rarity: 'Bất Diệt', bonusBigFish: 480, bonusBreakReduce: 50 },
    { id: 'c14', name: 'Charm Hỗn Nguyên (Đại Thừa)', rarity: 'Đại Thừa', bonusBigFish: 600, bonusBreakReduce: 55 },
    { id: 'c15', name: 'Charm Tinh Tú (Huyền Ảo)', rarity: 'Huyền Ảo', bonusBigFish: 750, bonusBreakReduce: 60 },
    { id: 'c16', name: 'Charm Sáng Thế (Vĩnh Cửu)', rarity: 'Vĩnh Cửu', bonusBigFish: 920, bonusBreakReduce: 65 },
    { id: 'c17', name: 'Charm Thần Ma (Bá Chủ)', rarity: 'Bá Chủ', bonusBigFish: 1100, bonusBreakReduce: 70 },
    { id: 'c18', name: 'Charm Vạn Giới (Vô Địch)', rarity: 'Vô Địch', bonusBigFish: 1350, bonusBreakReduce: 75 }
];

// Danh sách Mồi câu
const baitDb = [
    { id: 'b1', name: 'Mồi Bột (Thường)', price: 200, bonusBigFish: 5 },
    { id: 'b2', name: 'Mồi Giun (Trung Bình)', price: 5000, bonusBigFish: 10 },
    { id: 'b3', name: 'Mồi Tôm (Hiếm)', price: 20000, bonusBigFish: 25 },
    { id: 'b4', name: 'Mồi Cám Bí Truyền (Cực Hiếm)', price: 50000, bonusBigFish: 50 },
    { id: 'b5', name: 'Mồi Cá Con Sống (Huyền Thoại)', price: 150000, bonusBigFish: 80 },
    { id: 'b6', name: 'Mồi Tinh Hoa Biển Sâu (Thần Thoại)', price: 400000, bonusBigFish: 120 },
    { id: 'b7', name: 'Mồi Long Nhãn Tinh Chất (Vô Song)', price: 1200000, bonusBigFish: 180 },
    { id: 'b8', name: 'Mồi Trứng Rồng Thượng Cổ (Tối Thượng)', price: 4000000, bonusBigFish: 280 },
    { id: 'b9', name: 'Mồi Tinh Tú Thiên Hà (Thánh Phẩm)', price: 10000000, bonusBigFish: 420 },
    { id: 'b10', name: 'Mồi Kỳ Lân Huyết Dược (Viễn Cổ)', price: 28000000, bonusBigFish: 600 },
    { id: 'b11', name: 'Mồi Kim Đan Ngũ Sắc (Hồng Mông)', price: 75000000, bonusBigFish: 850 },
    { id: 'b12', name: 'Mồi Hỗn Nguyên Đạo Quả (Chí Tôn)', price: 200000000, bonusBigFish: 1150 },
    { id: 'b13', name: 'Mồi Tinh Hoa Hư Không (Bất Diệt)', price: 500000000, bonusBigFish: 1500 },
    { id: 'b14', name: 'Mồi Trái Cây Thế Giới (Đại Thừa)', price: 1200000000, bonusBigFish: 1950 },
    { id: 'b15', name: 'Mồi Phượng Hoàng Niết Bàn (Huyền Ảo)', price: 3000000000, bonusBigFish: 2500 },
    { id: 'b16', name: 'Mồi Sâm Ngàn Năm Thần Bí (Vĩnh Cửu)', price: 7500000000, bonusBigFish: 3200 },
    { id: 'b17', name: 'Mồi Giọt Máu Thần Ma (Bá Chủ)', price: 18000000000, bonusBigFish: 4100 },
    { id: 'b18', name: 'Mồi Tinh Phách Vạn Giới (Tối Cường)', price: 50000000000, bonusBigFish: 5200 }
];

// Danh sách Bẫy (Traps)
const trapDb = [
    { id: 't1', name: 'Bẫy Tre (Thường)', price: 1000, minCatch: 1, maxCatch: 2, rareBonus: 0 },
    { id: 't2', name: 'Bẫy Lưới Kép (Trung Bình)', price: 50000, minCatch: 2, maxCatch: 3, rareBonus: 10 },
    { id: 't3', name: 'Bẫy Sắt Chuyên Dụng (Hiếm)', price: 200000, minCatch: 3, maxCatch: 5, rareBonus: 25 },
    { id: 't4', name: 'Bẫy Nam Châm Đại Dương (Cực Hiếm)', price: 1000000, minCatch: 5, maxCatch: 10, rareBonus: 50 }
];

// Danh sách thú cưng (Pets) chống trộm
const pets = [
    { id: '1', name: 'Chó Cỏ 🐕', price: 50000, rate: 5 },
    { id: '2', name: 'Mèo Anh Lông Ngắn 🐈', price: 150000, rate: 10 },
    { id: '3', name: 'Chó Pug Mặt Xệ 🐶', price: 400000, rate: 20 },
    { id: '4', name: 'Chó Corgi Mông To 🦊', price: 1000000, rate: 30 },
    { id: '5', name: 'Chó Alaska Ngáo 🐺', price: 2500000, rate: 40 },
    { id: '6', name: 'Chó Golden Retriever 🦮', price: 6000000, rate: 50 },
    { id: '7', name: 'Chó Becgie Cảnh Sát 🐕‍🦺', price: 15000000, rate: 60 },
    { id: '8', name: 'Chó Pitbull Chiến Thần 🐕', price: 40000000, rate: 70 },
    { id: '9', name: 'Đại Bàng Biển 🦅', price: 100000000, rate: 75 },
    { id: '10', name: 'Rồng Nước Cổ Đại 🐉', price: 300000000, rate: 80 }
];

module.exports.config = {
    name: "cauca",
    version: "1.0.0",
    hasPermssion: 0,
    credits: "Dũngkon",
    description: "Game Câu Cá",
    commandCategory: "Game",
    cooldowns: 5,
};

module.exports.handleReply = async ({ event, api, handleReply, Currencies, Users }) => {
    const { threadID, messageID, senderID, body } = event;
    if (handleReply.author !== senderID) return;

    if (handleReply.type === "cauca_main") {
        api.unsendMessage(handleReply.messageID);
        const choice = parseInt(body);
        if (choice === 1) return module.exports.run({ event, api, args: ['cau'], Currencies, Users });
        if (choice === 2) return module.exports.run({ event, api, args: ['tui'], Currencies, Users });
        if (choice === 3) return module.exports.run({ event, api, args: ['shop_main'], Currencies, Users });
        if (choice === 4) return module.exports.run({ event, api, args: ['ban'], Currencies, Users });
        if (choice === 5) return module.exports.run({ event, api, args: ['sua'], Currencies, Users });
        if (choice === 6) return module.exports.run({ event, api, args: ['khu'], Currencies, Users });
        if (choice === 7) return module.exports.run({ event, api, args: ['charm'], Currencies, Users });
        if (choice === 8) return module.exports.run({ event, api, args: ['ganmoi'], Currencies, Users });
        if (choice === 9) return module.exports.run({ event, api, args: ['quanlybay'], Currencies, Users });
        if (choice === 10) return module.exports.run({ event, api, args: ['top'], Currencies, Users });
        if (choice === 11) return module.exports.run({ event, api, args: ['trom'], Currencies, Users });
        if (choice === 12) return module.exports.run({ event, api, args: ['xemcan'], Currencies, Users });
        if (choice === 13) return module.exports.run({ event, api, args: ['choncan'], Currencies, Users });
        if (choice === 14) return module.exports.run({ event, api, args: ['cho'], Currencies, Users });
        if (choice === 15) return module.exports.run({ event, api, args: ['chetao'], Currencies, Users });
        if (choice === 16) return module.exports.run({ event, api, args: ['chovp'], Currencies, Users });
        if (choice === 17) return module.exports.run({ event, api, args: ['vp'], Currencies, Users });
        return api.sendMessage("Lựa chọn không hợp lệ!", threadID, messageID);
    }

    if (handleReply.type === "cauca_shop_main") {
        api.unsendMessage(handleReply.messageID);
        const parts = body.trim().split(/\s+/);
        const choice = parseInt(parts[0]);
        if (choice === 1) return module.exports.run({ event, api, args: ['shop'], Currencies, Users });
        if (choice === 2) return module.exports.run({ event, api, args: ['shopmoi'], Currencies, Users });
        if (choice === 3) return module.exports.run({ event, api, args: ['shopbay'], Currencies, Users });
        if (choice === 4) return module.exports.run({ event, api, args: ['pet'], Currencies, Users });
        if (choice === 5) {
            if (parts[1]) {
                return module.exports.run({ event, api, args: ['gacha', parts[1]], Currencies, Users });
            }
            return api.sendMessage("🎁 Vui lòng reply tin nhắn này với số lượng Hộp Charm Bí Ẩn bạn muốn mua (Giá: 250.000.000$/hộp, vd: 1, 5, 10 hoặc all):", threadID, (err, info) => {
                if (err || !info) return;
                global.client.handleReply.push({
                    name: module.exports.config.name,
                    type: "cauca_gacha_prompt",
                    messageID: info.messageID,
                    author: senderID
                });
            }, messageID);
        }
        if (choice === 6) {
            return api.sendMessage("🧪 Vui lòng reply tin nhắn này với số lượng EXP bạn muốn mua (Giá: 500$/1 EXP):", threadID, (err, info) => {
                if (err || !info) return;
                global.client.handleReply.push({
                    name: module.exports.config.name,
                    type: "cauca_muaexp_prompt",
                    messageID: info.messageID,
                    author: senderID
                });
            }, messageID);
        }
        return api.sendMessage("Lựa chọn không hợp lệ!", threadID, messageID);
    }

    if (handleReply.type === "cauca_shop") {
        api.unsendMessage(handleReply.messageID);
        const text = body.trim().toLowerCase();
        if (text === 'next' || text === 'n') {
            const nextPage = (handleReply.page || 1) + 1;
            return module.exports.run({ event, api, args: ['shop', nextPage], Currencies, Users });
        }
        if (text === 'prev' || text === 'p' || text === 'back') {
            const prevPage = (handleReply.page || 1) - 1;
            return module.exports.run({ event, api, args: ['shop', prevPage], Currencies, Users });
        }
        const pageMatch = text.match(/^(trang|page|p)\s*(\d+)$/);
        if (pageMatch) {
            const targetPage = parseInt(pageMatch[2]);
            return module.exports.run({ event, api, args: ['shop', targetPage], Currencies, Users });
        }
        return module.exports.run({ event, api, args: ['mua', body.trim()], Currencies, Users });
    }

    if (handleReply.type === "cauca_ban") {
        api.unsendMessage(handleReply.messageID);
        const text = body.trim().toLowerCase();

        if (text === 'next' || text === 'n') {
            const nextPage = (handleReply.page || 1) + 1;
            return module.exports.run({ event, api, args: ['ban', nextPage], Currencies, Users });
        }
        if (text === 'prev' || text === 'p' || text === 'back') {
            const prevPage = (handleReply.page || 1) - 1;
            return module.exports.run({ event, api, args: ['ban', prevPage], Currencies, Users });
        }

        const pageMatch = text.match(/^(trang|page|p)\s*(\d+)$/);
        if (pageMatch) {
            const targetPage = parseInt(pageMatch[2]);
            return module.exports.run({ event, api, args: ['ban', targetPage], Currencies, Users });
        }

        return module.exports.run({ event, api, args: ['ban_process', ...body.split(/\s+/)], Currencies, Users });
    }

    if (handleReply.type === "cauca_khu") {
        api.unsendMessage(handleReply.messageID);
        const text = body.trim().toLowerCase();
        if (text === 'next' || text === 'n') {
            const nextPage = (handleReply.page || 1) + 1;
            return module.exports.run({ event, api, args: ['khu', nextPage], Currencies, Users });
        }
        if (text === 'prev' || text === 'p' || text === 'back') {
            const prevPage = (handleReply.page || 1) - 1;
            return module.exports.run({ event, api, args: ['khu', prevPage], Currencies, Users });
        }
        const pageMatch = text.match(/^(trang|page|p)\s*(\d+)$/);
        if (pageMatch) {
            const targetPage = parseInt(pageMatch[2]);
            return module.exports.run({ event, api, args: ['khu', targetPage], Currencies, Users });
        }
        return module.exports.run({ event, api, args: ['chon', body.trim()], Currencies, Users });
    }

    if (handleReply.type === "cauca_charm") {
        api.unsendMessage(handleReply.messageID);
        const choice = parseInt(body);
        if (choice === 1) return module.exports.run({ event, api, args: ['charm', 'gan'], Currencies, Users });
        if (choice === 2) return module.exports.run({ event, api, args: ['charm', 'thao'], Currencies, Users });
        if (choice === 3) return module.exports.run({ event, api, args: ['charm', 'ghep'], Currencies, Users });
        if (choice === 4) return module.exports.run({ event, api, args: ['cho'], Currencies, Users });
        if (choice === 5) return module.exports.run({ event, api, args: ['cho', 'ban'], Currencies, Users });
        return api.sendMessage("Lựa chọn không hợp lệ!", threadID, messageID);
    }

    if (handleReply.type === "cauca_charm_gan") {
        api.unsendMessage(handleReply.messageID);
        const text = body.trim().toLowerCase();
        if (text === 'next' || text === 'n') {
            const nextPage = (handleReply.page || 1) + 1;
            return module.exports.run({ event, api, args: ['charm', 'gan_page', nextPage], Currencies, Users });
        }
        if (text === 'prev' || text === 'p' || text === 'back') {
            const prevPage = (handleReply.page || 1) - 1;
            return module.exports.run({ event, api, args: ['charm', 'gan_page', prevPage], Currencies, Users });
        }
        const pageMatch = text.match(/^(trang|page|p)\s*(\d+)$/);
        if (pageMatch) {
            const targetPage = parseInt(pageMatch[2]);
            return module.exports.run({ event, api, args: ['charm', 'gan_page', targetPage], Currencies, Users });
        }
        const parts = body.trim().split(/\s+/);
        return module.exports.run({ event, api, args: ['charm', 'gan', ...parts], Currencies, Users });
    }

    if (handleReply.type === "cauca_charm_thao") {
        api.unsendMessage(handleReply.messageID);
        const parts = body.trim().split(/\s+/);
        return module.exports.run({ event, api, args: ['charm', 'thao', ...parts], Currencies, Users });
    }

    if (handleReply.type === "cauca_charm_ghep") {
        api.unsendMessage(handleReply.messageID);
        const text = body.trim().toLowerCase();
        if (text === 'next' || text === 'n') {
            const nextPage = (handleReply.page || 1) + 1;
            return module.exports.run({ event, api, args: ['charm', 'ghep', 'page', nextPage], Currencies, Users });
        }
        if (text === 'prev' || text === 'p' || text === 'back') {
            const prevPage = (handleReply.page || 1) - 1;
            return module.exports.run({ event, api, args: ['charm', 'ghep', 'page', prevPage], Currencies, Users });
        }
        const pageMatch = text.match(/^(trang|page|p)\s*(\d+)$/);
        if (pageMatch) {
            const targetPage = parseInt(pageMatch[2]);
            return module.exports.run({ event, api, args: ['charm', 'ghep', 'page', targetPage], Currencies, Users });
        }
        const parts = body.trim().split(/\s+/);
        return module.exports.run({ event, api, args: ['charm', 'ghep', parts[0], parts[1] || '1'], Currencies, Users });
    }

    if (handleReply.type === "cauca_cho") {
        api.unsendMessage(handleReply.messageID);
        const text = body.trim().toLowerCase();
        if (text === 'next' || text === 'n') {
            const nextPage = (handleReply.page || 1) + 1;
            return module.exports.run({ event, api, args: ['cho', nextPage], Currencies, Users });
        }
        if (text === 'prev' || text === 'p' || text === 'back') {
            const prevPage = (handleReply.page || 1) - 1;
            return module.exports.run({ event, api, args: ['cho', prevPage], Currencies, Users });
        }
        const pageMatch = text.match(/^(trang|page|p)\s*(\d+)$/);
        if (pageMatch) {
            const targetPage = parseInt(pageMatch[2]);
            return module.exports.run({ event, api, args: ['cho', targetPage], Currencies, Users });
        }
        const parts = body.trim().split(/\s+/);
        const action = parts[0].toLowerCase();
        if (action === 'mua' || action === 'buy') {
            return module.exports.run({ event, api, args: ['cho', 'mua', parts[1]], Currencies, Users });
        }
        if (action === 'huy' || action === 'cancel' || action === 'xoa') {
            return module.exports.run({ event, api, args: ['cho', 'huy', parts[1]], Currencies, Users });
        }
        if (action === 'ban' || action === 'sell' || action === 'dang') {
            if (parts[1] && parts[2]) {
                return module.exports.run({ event, api, args: ['cho', 'ban', parts[1], parts[2]], Currencies, Users });
            }
            return module.exports.run({ event, api, args: ['cho', 'ban'], Currencies, Users });
        }
        if (!isNaN(parseInt(parts[0])) && !parts[1]) {
            return module.exports.run({ event, api, args: ['cho', 'mua', parts[0]], Currencies, Users });
        }
        return api.sendMessage("❌ Cú pháp không hợp lệ! Vui lòng reply: 'mua <Mã>', 'huy <Mã>', 'ban', hoặc 'next'/'prev'.", threadID, messageID);
    }

    if (handleReply.type === "cauca_cho_dangban") {
        api.unsendMessage(handleReply.messageID);
        const text = body.trim().toLowerCase();
        if (text === 'next' || text === 'n') {
            const nextPage = (handleReply.page || 1) + 1;
            return module.exports.run({ event, api, args: ['cho', 'ban', 'page', nextPage], Currencies, Users });
        }
        if (text === 'prev' || text === 'p' || text === 'back') {
            const prevPage = (handleReply.page || 1) - 1;
            return module.exports.run({ event, api, args: ['cho', 'ban', 'page', prevPage], Currencies, Users });
        }
        const pageMatch = text.match(/^(trang|page|p)\s*(\d+)$/);
        if (pageMatch) {
            const targetPage = parseInt(pageMatch[2]);
            return module.exports.run({ event, api, args: ['cho', 'ban', 'page', targetPage], Currencies, Users });
        }
        const parts = body.trim().split(/\s+/);
        if (!parts[0] || !parts[1]) {
            return api.sendMessage("❌ Cú pháp không hợp lệ! Vui lòng reply theo cú pháp: <ID_Charm> <Giá_bán>\nVí dụ: c1 50000000", threadID, messageID);
        }
        return module.exports.run({ event, api, args: ['cho', 'ban', parts[0], parts[1]], Currencies, Users });
    }

    if (handleReply.type === "cauca_chetao") {
        api.unsendMessage(handleReply.messageID);
        const text = body.trim().toLowerCase();
        if (text === 'next' || text === 'n') {
            const nextPage = (handleReply.page || 1) + 1;
            return module.exports.run({ event, api, args: ['chetao', 'page', nextPage], Currencies, Users });
        }
        if (text === 'prev' || text === 'p' || text === 'back') {
            const prevPage = (handleReply.page || 1) - 1;
            return module.exports.run({ event, api, args: ['chetao', 'page', prevPage], Currencies, Users });
        }
        const pageMatch = text.match(/^(trang|page|p)\s*(\d+)$/);
        if (pageMatch) {
            const targetPage = parseInt(pageMatch[2]);
            return module.exports.run({ event, api, args: ['chetao', 'page', targetPage], Currencies, Users });
        }
        const targetId = body.trim().split(/\s+/)[0];
        return module.exports.run({ event, api, args: ['chetao', targetId], Currencies, Users });
    }

    if (handleReply.type === "cauca_chovp") {
        api.unsendMessage(handleReply.messageID);
        const text = body.trim().toLowerCase();
        if (text === 'next' || text === 'n') {
            const nextPage = (handleReply.page || 1) + 1;
            return module.exports.run({ event, api, args: ['chovp', 'page', nextPage], Currencies, Users });
        }
        if (text === 'prev' || text === 'p' || text === 'back') {
            const prevPage = (handleReply.page || 1) - 1;
            return module.exports.run({ event, api, args: ['chovp', 'page', prevPage], Currencies, Users });
        }
        const pageMatch = text.match(/^(trang|page|p)\s*(\d+)$/);
        if (pageMatch) {
            const targetPage = parseInt(pageMatch[2]);
            return module.exports.run({ event, api, args: ['chovp', 'page', targetPage], Currencies, Users });
        }
        const parts = body.trim().split(/\s+/);
        const action = parts[0].toLowerCase();
        if (action === 'mua' || action === 'buy') {
            return module.exports.run({ event, api, args: ['chovp', 'mua', parts[1]], Currencies, Users });
        }
        if (action === 'huy' || action === 'cancel' || action === 'xoa') {
            return module.exports.run({ event, api, args: ['chovp', 'huy', parts[1]], Currencies, Users });
        }
        if (action === 'ban' || action === 'sell' || action === 'dang') {
            if (parts[1] && parts[2] && parts[3]) {
                return module.exports.run({ event, api, args: ['chovp', 'ban', parts[1], parts[2], parts[3]], Currencies, Users });
            }
            return module.exports.run({ event, api, args: ['chovp', 'ban'], Currencies, Users });
        }
        if (!isNaN(parseInt(parts[0])) && !parts[1]) {
            return module.exports.run({ event, api, args: ['chovp', 'mua', parts[0]], Currencies, Users });
        }
        return api.sendMessage("❌ Cú pháp không hợp lệ! Vui lòng reply: 'mua <Mã>', 'huy <Mã>', 'ban', hoặc 'next'/'prev'.", threadID, messageID);
    }

    if (handleReply.type === "cauca_chovp_dangban") {
        api.unsendMessage(handleReply.messageID);
        const text = body.trim().toLowerCase();
        if (text === 'next' || text === 'n') {
            const nextPage = (handleReply.page || 1) + 1;
            return module.exports.run({ event, api, args: ['chovp', 'ban', 'page', nextPage], Currencies, Users });
        }
        if (text === 'prev' || text === 'p' || text === 'back') {
            const prevPage = (handleReply.page || 1) - 1;
            return module.exports.run({ event, api, args: ['chovp', 'ban', 'page', prevPage], Currencies, Users });
        }
        const pageMatch = text.match(/^(trang|page|p)\s*(\d+)$/);
        if (pageMatch) {
            const targetPage = parseInt(pageMatch[2]);
            return module.exports.run({ event, api, args: ['chovp', 'ban', 'page', targetPage], Currencies, Users });
        }
        const parts = body.trim().split(/\s+/);
        if (!parts[0] || !parts[1] || !parts[2]) {
            return api.sendMessage("❌ Cú pháp không hợp lệ! Vui lòng reply theo cú pháp: <ID_Vật_Phẩm> <Số_Lượng> <Tổng_Giá_Bán>\nVí dụ: vp1 5 10000000", threadID, messageID);
        }
        return module.exports.run({ event, api, args: ['chovp', 'ban', parts[0], parts[1], parts[2]], Currencies, Users });
    }

    if (handleReply.type === "cauca_vp") {
        api.unsendMessage(handleReply.messageID);
        const text = body.trim().toLowerCase();
        if (text === 'next' || text === 'n') {
            const nextPage = (handleReply.page || 1) + 1;
            return module.exports.run({ event, api, args: ['vp', nextPage], Currencies, Users });
        }
        if (text === 'prev' || text === 'p' || text === 'back') {
            const prevPage = (handleReply.page || 1) - 1;
            return module.exports.run({ event, api, args: ['vp', prevPage], Currencies, Users });
        }
        const pageMatch = text.match(/^(trang|page|p)\s*(\d+)$/);
        if (pageMatch) {
            const targetPage = parseInt(pageMatch[2]);
            return module.exports.run({ event, api, args: ['vp', targetPage], Currencies, Users });
        }
        return api.sendMessage("❌ Lựa chọn không hợp lệ!", threadID, messageID);
    }

    if (handleReply.type === "cauca_shopmoi") {
        api.unsendMessage(handleReply.messageID);
        const text = body.trim().toLowerCase();
        if (text === 'next' || text === 'n') {
            const nextPage = (handleReply.page || 1) + 1;
            return module.exports.run({ event, api, args: ['shopmoi', nextPage], Currencies, Users });
        }
        if (text === 'prev' || text === 'p' || text === 'back') {
            const prevPage = (handleReply.page || 1) - 1;
            return module.exports.run({ event, api, args: ['shopmoi', prevPage], Currencies, Users });
        }
        const pageMatch = text.match(/^(trang|page|p)\s*(\d+)$/);
        if (pageMatch) {
            const targetPage = parseInt(pageMatch[2]);
            return module.exports.run({ event, api, args: ['shopmoi', targetPage], Currencies, Users });
        }
        return module.exports.run({ event, api, args: ['muamoi', ...body.trim().split(/\s+/)], Currencies, Users });
    }

    if (handleReply.type === "cauca_ganmoi") {
        api.unsendMessage(handleReply.messageID);
        const choice = parseInt(body);
        if (choice === 1) return module.exports.run({ event, api, args: ['ganmoi', 'gan'], Currencies });
        if (choice === 2) return module.exports.run({ event, api, args: ['ganmoi', 'thao'], Currencies });
        return api.sendMessage("Lựa chọn không hợp lệ!", threadID, messageID);
    }

    if (handleReply.type === "cauca_ganmoi_gan") {
        api.unsendMessage(handleReply.messageID);
        const text = body.trim().toLowerCase();
        if (text === 'next' || text === 'n') {
            const nextPage = (handleReply.page || 1) + 1;
            return module.exports.run({ event, api, args: ['ganmoi', 'gan_page', nextPage], Currencies });
        }
        if (text === 'prev' || text === 'p' || text === 'back') {
            const prevPage = (handleReply.page || 1) - 1;
            return module.exports.run({ event, api, args: ['ganmoi', 'gan_page', prevPage], Currencies });
        }
        const pageMatch = text.match(/^(trang|page|p)\s*(\d+)$/);
        if (pageMatch) {
            const targetPage = parseInt(pageMatch[2]);
            return module.exports.run({ event, api, args: ['ganmoi', 'gan_page', targetPage], Currencies });
        }
        return module.exports.run({ event, api, args: ['ganmoi', 'gan', body], Currencies });
    }

    if (handleReply.type === "cauca_top") {
        api.unsendMessage(handleReply.messageID);
        const choice = parseInt(body.trim());
        if (choice === 1) return module.exports.run({ event, api, args: ['top', 'lv'], Currencies, Users });
        if (choice === 2) return module.exports.run({ event, api, args: ['top', 'to'], Currencies, Users });
        if (choice === 3) return module.exports.run({ event, api, args: ['top', 'hiem'], Currencies, Users });
        if (choice === 4) return module.exports.run({ event, api, args: ['top', 'ca'], Currencies, Users });
        if (choice === 5) return module.exports.run({ event, api, args: ['top', 'all'], Currencies, Users });
        return api.sendMessage("Lựa chọn không hợp lệ!", threadID, messageID);
    }

    if (handleReply.type === "cauca_top_ca") {
        api.unsendMessage(handleReply.messageID);
        const choice = parseInt(body.trim());
        if (choice === 1) return module.exports.run({ event, api, args: ['top', 'to'], Currencies, Users });
        if (choice === 2) return module.exports.run({ event, api, args: ['top', 'hiem'], Currencies, Users });
        return api.sendMessage("Lựa chọn không hợp lệ!", threadID, messageID);
    }

    if (handleReply.type === "cauca_shopbay") {
        api.unsendMessage(handleReply.messageID);
        const text = body.trim().toLowerCase();
        if (text === 'next' || text === 'n') {
            const nextPage = (handleReply.page || 1) + 1;
            return module.exports.run({ event, api, args: ['shopbay', nextPage], Currencies, Users });
        }
        if (text === 'prev' || text === 'p' || text === 'back') {
            const prevPage = (handleReply.page || 1) - 1;
            return module.exports.run({ event, api, args: ['shopbay', prevPage], Currencies, Users });
        }
        const pageMatch = text.match(/^(trang|page|p)\s*(\d+)$/);
        if (pageMatch) {
            const targetPage = parseInt(pageMatch[2]);
            return module.exports.run({ event, api, args: ['shopbay', targetPage], Currencies, Users });
        }
        return module.exports.run({ event, api, args: ['muabay', ...body.trim().split(/\s+/)], Currencies, Users });
    }

    if (handleReply.type === "cauca_quanlybay") {
        api.unsendMessage(handleReply.messageID);
        if (body.toLowerCase() === 'thu') return module.exports.run({ event, api, args: ['thubay'], Currencies });
        return module.exports.run({ event, api, args: ['datbay', ...body.split(' ')], Currencies });
    }

    if (handleReply.type === "cauca_pet_shop") {
        api.unsendMessage(handleReply.messageID);
        const text = body.trim().toLowerCase();
        if (text === 'quaylai' || text === 'back') return module.exports.run({ event, api, args: [], Currencies, Users });
        if (text === 'next' || text === 'n') {
            const nextPage = (handleReply.page || 1) + 1;
            return module.exports.run({ event, api, args: ['pet', nextPage], Currencies, Users });
        }
        if (text === 'prev' || text === 'p') {
            const prevPage = (handleReply.page || 1) - 1;
            return module.exports.run({ event, api, args: ['pet', prevPage], Currencies, Users });
        }
        const pageMatch = text.match(/^(trang|page|p)\s*(\d+)$/);
        if (pageMatch) {
            const targetPage = parseInt(pageMatch[2]);
            return module.exports.run({ event, api, args: ['pet', targetPage], Currencies, Users });
        }
        return module.exports.run({ event, api, args: ['pet', 'buy', body.trim()], Currencies, Users });
    }

    if (handleReply.type === "cauca_gacha_prompt") {
        api.unsendMessage(handleReply.messageID);
        return module.exports.run({ event, api, args: ['gacha', body.trim()], Currencies, Users });
    }

    if (handleReply.type === "cauca_muaexp_prompt") {
        api.unsendMessage(handleReply.messageID);
        return module.exports.run({ event, api, args: ['muaexp', body], Currencies });
    }

    if (handleReply.type === "cauca_choncan") {
        api.unsendMessage(handleReply.messageID);
        const text = body.trim().toLowerCase();
        if (text === 'next' || text === 'n') {
            const nextPage = (handleReply.page || 1) + 1;
            return module.exports.run({ event, api, args: ['choncan', 'page', nextPage], Currencies, Users });
        }
        if (text === 'prev' || text === 'p' || text === 'back') {
            const prevPage = (handleReply.page || 1) - 1;
            return module.exports.run({ event, api, args: ['choncan', 'page', prevPage], Currencies, Users });
        }
        const pageMatch = text.match(/^(trang|page|p)\s*(\d+)$/);
        if (pageMatch) {
            const targetPage = parseInt(pageMatch[2]);
            return module.exports.run({ event, api, args: ['choncan', 'page', targetPage], Currencies, Users });
        }
        const choice = body.trim().split(/\s+/)[0];
        if (!choice) return api.sendMessage("❌ Lựa chọn không hợp lệ!", threadID, messageID);
        return module.exports.run({ event, api, args: ['choncan', choice], Currencies, Users });
    }

    if (handleReply.type === "cauca_tui") {
        api.unsendMessage(handleReply.messageID);
        const text = body.trim().toLowerCase();
        const data = loadData();
        const userState = data[senderID];
        if (!userState || !userState.inventory || userState.inventory.length === 0) {
            return api.sendMessage("🎒 Túi đồ của bạn hiện đang trống rỗng!", threadID, messageID);
        }

        const itemsPerPage = 15;
        const totalPages = Math.ceil(userState.inventory.length / itemsPerPage) || 1;
        let page = handleReply.page || 1;

        if (text === 'next' || text === 'n') {
            page = page + 1;
        } else if (text === 'prev' || text === 'p' || text === 'back') {
            page = page - 1;
        } else {
            const pageMatch = text.match(/^(trang|page|p)\s*(\d+)$/);
            if (pageMatch) {
                page = parseInt(pageMatch[2]);
            } else if (text === 'xem') {
                page = 1;
            } else if (text === 'vp' || text === 'vatpham' || text === 'nguyenlieu') {
                return module.exports.run({ event, api, args: ['vp', 1], Currencies, Users });
            } else {
                return api.sendMessage("Lựa chọn không hợp lệ!", threadID, messageID);
            }
        }

        if (page < 1) page = 1;
        if (page > totalPages) page = totalPages;

        const startIndex = (page - 1) * itemsPerPage;
        const pageItems = userState.inventory.slice(startIndex, startIndex + itemsPerPage);

        let listMsg = `🐟 == CHI TIẾT CÁ TRONG TÚI == 🐟\n`;
        listMsg += `📄 Trang [${page}/${totalPages}] • Tổng ${userState.inventory.length} con cá\n━━━━━━━━━━━━━━━━━━━━\n`;

        pageItems.forEach((f, index) => {
            const actualIndex = startIndex + index + 1;
            listMsg += `${actualIndex}. ${f.name} (Nặng: ${f.weight.toFixed(2)}kg | ${f.type === 'rare' ? 'Hiếm 🌟' : 'Thường'})\n`;
        });

        listMsg += `━━━━━━━━━━━━━━━━━━━━\n`;
        if (totalPages > 1) {
            listMsg += `👉 Reply 'next' (hoặc 'n') / 'prev' (hoặc 'p') để chuyển trang\n`;
            listMsg += `👉 Hoặc reply 'page <số>' để chuyển nhanh`;
        }

        return api.sendMessage(listMsg, threadID, (error, info) => {
            if (error || !info) return;
            global.client.handleReply.push({
                type: "cauca_tui",
                name: module.exports.config.name,
                author: senderID,
                messageID: info.messageID,
                page: page,
                totalPages: totalPages
            });
        }, messageID);
    }
};

module.exports.run = async ({ event, api, args, Currencies, Users }) => {
    try {
        const { threadID, messageID, senderID } = event;
        const data = loadData();

        // Cập nhật cấu trúc data nếu thiếu
        if (!data[senderID]) {
            data[senderID] = { inventory: [], rod: null, zone: null, charms: [], baits: {}, activeBait: null, ownedTraps: {}, deployedTraps: [], exp: 0, level: 1, ownedRods: {} };
        }
        if (!data[senderID].inventory) data[senderID].inventory = [];
        if (data[senderID].rod === undefined) data[senderID].rod = null;
        if (data[senderID].zone === undefined) data[senderID].zone = null;
        if (!data[senderID].charms) data[senderID].charms = [];
        if (data[senderID].rod && !data[senderID].rod.charms) data[senderID].rod.charms = [];
        if (!data[senderID].baits) data[senderID].baits = {};
        baitDb.forEach(b => {
            if (data[senderID].baits[b.id] === undefined) data[senderID].baits[b.id] = 0;
        });
        if (data[senderID].activeBait === undefined) data[senderID].activeBait = null;
        if (!data[senderID].ownedTraps) data[senderID].ownedTraps = {};
        trapDb.forEach(t => {
            if (data[senderID].ownedTraps[t.id] === undefined) data[senderID].ownedTraps[t.id] = 0;
        });
        if (!data[senderID].deployedTraps) data[senderID].deployedTraps = [];
        if (data[senderID].exp === undefined) data[senderID].exp = 0;
        if (data[senderID].level === undefined) data[senderID].level = 1;
        if (data[senderID].biggestFish === undefined) data[senderID].biggestFish = null;
        if (data[senderID].totalRareCaught === undefined) data[senderID].totalRareCaught = 0;
        if (!data[senderID].materials) data[senderID].materials = {};
        if (!data[senderID].craftedSecretRods) data[senderID].craftedSecretRods = [];
        if (!data[senderID].ownedRods) data[senderID].ownedRods = {};
        if (data[senderID].rod && data[senderID].rod.id) {
            if (!data[senderID].ownedRods[String(data[senderID].rod.id)]) {
                data[senderID].ownedRods[String(data[senderID].rod.id)] = data[senderID].rod;
            }
        }
        // Giới hạn độ bền hiện tại không vượt quá maxDurability mới nếu cần
        for (const rId in data[senderID].ownedRods) {
            const rInfo = getRodInfo(rId);
            if (rInfo && data[senderID].ownedRods[rId].currentDurability > rInfo.maxDurability) {
                data[senderID].ownedRods[rId].currentDurability = rInfo.maxDurability;
            }
        }
        if (data[senderID].rod && data[senderID].rod.id) {
            const curRodInfo = getRodInfo(data[senderID].rod.id);
            if (curRodInfo && data[senderID].rod.currentDurability > curRodInfo.maxDurability) {
                data[senderID].rod.currentDurability = curRodInfo.maxDurability;
            }
        }

        // Khởi tạo/cập nhật thời tiết toàn cục (thay đổi mỗi 30 phút) & Chợ Charm P2P
        if (!data.globalState) {
            data.globalState = { weather: 'nang', lastUpdate: Date.now(), market: [], nextMarketId: 1, materialMarket: [], nextMaterialMarketId: 1 };
        } else {
            if (!data.globalState.materialMarket) data.globalState.materialMarket = [];
            if (!data.globalState.nextMaterialMarketId) data.globalState.nextMaterialMarketId = 1;
            if (Date.now() - data.globalState.lastUpdate > 30 * 60 * 1000) {
                let wRng = Math.random() * 100;
                if (wRng < 50) data.globalState.weather = 'nang';
                else if (wRng < 75) data.globalState.weather = 'mua';
                else if (wRng < 90) data.globalState.weather = 'suongmu';
                else data.globalState.weather = 'bao';
                data.globalState.lastUpdate = Date.now();
            }
            if (!Array.isArray(data.globalState.market)) data.globalState.market = [];
            if (!data.globalState.nextMarketId) data.globalState.nextMarketId = 1;
        }

        saveData(data);
        const userState = data[senderID];
        const userMoney = (await Currencies.getData(senderID)).money || 0;

        // Helper lấy tên người dùng dùng chung
        const fetchUserName = async (uid) => {
            try {
                if (global.data && global.data.userName && global.data.userName.get(uid)) {
                    return global.data.userName.get(uid);
                }
                if (Users && typeof Users.getNameUser === 'function') {
                    const n = await Users.getNameUser(uid);
                    if (n) return n;
                }
            } catch (_) { }
            return "Người chơi " + String(uid).slice(-4);
        };

        const command = args[0] ? args[0].toLowerCase() : '';

        if (command === 'admin' && (args[1] ? args[1].toLowerCase() : '') === 'reset') {
            const adminList = global.config.ADMINBOT || global.config.ADMIN || [];
            if (!adminList.includes(senderID)) {
                return api.sendMessage('[ WARNING ] » Chỉ Admin mới có quyền sử dụng chức năng này!', threadID, messageID);
            }

            fs.writeFileSync(dataPath, JSON.stringify({}), 'utf-8');
            return api.sendMessage('[ SUCCESS ] » Đã xóa sổ toàn bộ dữ liệu Game Câu Cá!\nTất cả người dùng đã mất trắng túi đồ, cần câu, mồi, charm, và bẫy.', threadID, messageID);
        }

        if (command === 'shop_main') {
            let shopMsg = "🛒 ─── [ CỬA HÀNG TỔNG HỢP ] ─── 🛒\n";
            shopMsg += "━━━━━━━━━━━━━━━━━━━━\n";
            shopMsg += "1. 🎣 Shop Cần Câu (19 loại • 2 trang)\n";
            shopMsg += "2. 🐛 Shop Mồi Câu (18 loại • 2 trang)\n";
            shopMsg += "3. 🕸️ Shop Bẫy Cá (4 loại bẫy)\n";
            shopMsg += "4. 🐶 Shop Thú Cưng (10 loại pet bảo vệ)\n";
            shopMsg += "5. 🎁 Hộp Charm Bí Ẩn (250.000.000$/hộp)\n";
            shopMsg += "6. 🧪 Mua Điểm EXP (500$/1 EXP)\n";
            shopMsg += "━━━━━━━━━━━━━━━━━━━━\n";
            shopMsg += "👉 Reply số (1 - 6) để vào danh mục shop\n";
            shopMsg += "💡 Gợi ý mua nhanh Charm: reply '5 <số lượng>' hoặc '5 all'";
            return api.sendMessage(shopMsg, threadID, (error, info) => {
                if (error || !info) return;
                global.client.handleReply.push({
                    type: "cauca_shop_main",
                    name: module.exports.config.name,
                    author: senderID,
                    messageID: info.messageID
                });
            });
        }

        if (command === 'top') {
            const allData = loadData();
            const subType = (args[1] || '').toLowerCase();

            // Helper lấy cá to nhất của người chơi
            const getBestFish = (u) => {
                let best = u.biggestFish && u.biggestFish.weight > 0 ? { ...u.biggestFish } : null;
                if (Array.isArray(u.inventory)) {
                    for (const f of u.inventory) {
                        if (!best || f.weight > best.weight) {
                            best = { name: f.name, weight: f.weight, type: f.type };
                        }
                    }
                }
                return best;
            };

            // Helper lấy thống kê cá hiếm của người chơi
            const getRareStats = (u) => {
                const invRares = (u.inventory || []).filter(f => f.type === 'rare');
                const invCount = invRares.length;
                const invWeight = invRares.reduce((sum, f) => sum + (f.weight || 0), 0);
                const totalCount = Math.max(u.totalRareCaught || 0, invCount);
                return { count: totalCount, invCount, weight: invWeight };
            };

            const topLevelList = [];
            const topBigFishList = [];
            const topRareFishList = [];

            for (const uid in allData) {
                if (uid === 'globalState' || isNaN(uid)) continue;
                const u = allData[uid];

                // 1. Thống kê Level
                topLevelList.push({
                    userID: uid,
                    level: u.level || 1,
                    exp: u.exp || 0
                });

                // 2. Thống kê Cá to nhất
                const bestF = getBestFish(u);
                if (bestF && bestF.weight > 0) {
                    topBigFishList.push({
                        userID: uid,
                        fish: bestF
                    });
                }

                // 3. Thống kê Cá hiếm
                const rStats = getRareStats(u);
                if (rStats.count > 0) {
                    topRareFishList.push({
                        userID: uid,
                        rareCount: rStats.count,
                        rareWeight: rStats.weight
                    });
                }
            }

            topLevelList.sort((a, b) => b.level !== a.level ? b.level - a.level : b.exp - a.exp);
            topBigFishList.sort((a, b) => b.fish.weight - a.fish.weight);
            topRareFishList.sort((a, b) => b.rareCount !== a.rareCount ? b.rareCount - a.rareCount : b.rareWeight - a.rareWeight);

            const medals = ['🥇', '🥈', '🥉', '4.', '5.', '6.', '7.', '8.', '9.', '10.', '11.', '12.', '13.', '14.', '15.'];

            // 1. TOP CẤP ĐỘ
            if (subType === 'lv' || subType === 'level' || subType === 'capdo') {
                if (topLevelList.length === 0) {
                    return api.sendMessage("🏆 Hiện tại chưa có ai tham gia đua top câu cá!", threadID, messageID);
                }

                const top15 = topLevelList.slice(0, 15);
                await Promise.all(top15.map(async u => { u.name = await fetchUserName(u.userID); }));

                let msg = "🌟 == BẢNG XẾP HẠNG CẤP ĐỘ (TOP 15 LEVEL) == 🌟\n━━━━━━━━━━━━━━━━━━━━\n";
                for (let i = 0; i < top15.length; i++) {
                    const u = top15[i];
                    const medal = medals[i] || `${i + 1}.`;
                    msg += `${medal} ${u.name} - Cấp ${u.level.toLocaleString('vi-VN')} (EXP: ${u.exp.toLocaleString('vi-VN')}/${(u.level * 100).toLocaleString('vi-VN')})\n`;
                }

                const pRank = topLevelList.findIndex(u => u.userID === senderID);
                msg += "\n━━━━━━━━━━━━━━━━━━━━\n";
                if (pRank !== -1) {
                    msg += `🏅 Hạng của bạn: #${pRank + 1}/${topLevelList.length} (Cấp độ: ${userState.level || 1})`;
                }
                return api.sendMessage(msg, threadID, messageID);
            }

            // 2. TOP CÁ TO NHẤT
            if (subType === 'to' || subType === 'cato' || subType === 'nang' || subType === 'weight') {
                if (topBigFishList.length === 0) {
                    return api.sendMessage("⚖️ Chưa có ai câu được cá để xếp hạng cá to!", threadID, messageID);
                }

                const top15 = topBigFishList.slice(0, 15);
                await Promise.all(top15.map(async u => { u.name = await fetchUserName(u.userID); }));

                let msg = "⚖️ == BẢNG XẾP HẠNG CÁ TO NHẤT (TOP 15) == ⚖️\n(Xếp hạng theo con cá nặng nhất từng câu được)\n━━━━━━━━━━━━━━━━━━━━\n";
                for (let i = 0; i < top15.length; i++) {
                    const u = top15[i];
                    const medal = medals[i] || `${i + 1}.`;
                    const typeTag = u.fish.type === 'rare' ? 'Hiếm 🌟' : 'Thường';
                    msg += `${medal} ${u.name}: 🐟 ${u.fish.name} - ${u.fish.weight.toLocaleString('vi-VN')} kg [${typeTag}]\n`;
                }

                msg += "\n━━━━━━━━━━━━━━━━━━━━\n";
                const myBest = getBestFish(userState);
                if (myBest && myBest.weight > 0) {
                    const myRank = topBigFishList.findIndex(u => u.userID === senderID);
                    const rankText = myRank !== -1 ? `#${myRank + 1}/${topBigFishList.length}` : 'Chưa xếp hạng';
                    msg += `🏅 Kỷ lục của bạn: 🐟 ${myBest.name} (${myBest.weight.toLocaleString('vi-VN')} kg) - Hạng: ${rankText}`;
                } else {
                    msg += "🏅 Bạn chưa câu được con cá nào để vào bảng xếp hạng!";
                }
                return api.sendMessage(msg, threadID, messageID);
            }

            // 3. TOP CÁ HIẾM
            if (subType === 'hiem' || subType === 'cahiem' || subType === 'rare') {
                if (topRareFishList.length === 0) {
                    return api.sendMessage("🌟 Chưa có ai sở hữu cá hiếm để xếp hạng!", threadID, messageID);
                }

                const top15 = topRareFishList.slice(0, 15);
                await Promise.all(top15.map(async u => { u.name = await fetchUserName(u.userID); }));

                let msg = "🌟 == BẢNG XẾP HẠNG CÁ HIẾM (TOP 15) == 🌟\n(Xếp hạng theo số lượng cá hiếm sở hữu / câu được)\n━━━━━━━━━━━━━━━━━━━━\n";
                for (let i = 0; i < top15.length; i++) {
                    const u = top15[i];
                    const medal = medals[i] || `${i + 1}.`;
                    msg += `${medal} ${u.name}: ✨ ${u.rareCount} con cá hiếm (Tổng nặng: ${u.rareWeight.toFixed(2)} kg)\n`;
                }

                msg += "\n━━━━━━━━━━━━━━━━━━━━\n";
                const myRare = getRareStats(userState);
                if (myRare.count > 0) {
                    const myRank = topRareFishList.findIndex(u => u.userID === senderID);
                    const rankText = myRank !== -1 ? `#${myRank + 1}/${topRareFishList.length}` : 'Chưa xếp hạng';
                    msg += `🏅 Thành tích của bạn: 🌟 ${myRare.count} con cá hiếm - Hạng: ${rankText}`;
                } else {
                    msg += "🏅 Bạn chưa có con cá hiếm nào trong bộ sưu tập!";
                }
                return api.sendMessage(msg, threadID, messageID);
            }

            // 4. TOP CÁ TỔNG HỢP (GỒM CẢ CÁ TO & CÁ HIẾM)
            if (subType === 'ca' || subType === 'fish') {
                const top5Big = topBigFishList.slice(0, 5);
                const top5Rare = topRareFishList.slice(0, 5);

                await Promise.all([
                    ...top5Big.map(async u => { u.name = await fetchUserName(u.userID); }),
                    ...top5Rare.map(async u => { u.name = await fetchUserName(u.userID); })
                ]);

                let msg = "🐟 == BẢNG XẾP HẠNG CÁ (TOP CÁ) == 🐟\n━━━━━━━━━━━━━━━━━━━━\n";
                msg += "⚖️ TOP 5 CÁ TO NHẤT (THEO CÂN NẶNG):\n";
                if (top5Big.length === 0) {
                    msg += "• Chưa có dữ liệu cá to.\n";
                } else {
                    for (let i = 0; i < top5Big.length; i++) {
                        const u = top5Big[i];
                        const medal = medals[i] || `${i + 1}.`;
                        msg += `${medal} ${u.name}: 🐟 ${u.fish.name} (${u.fish.weight.toLocaleString('vi-VN')} kg)\n`;
                    }
                }

                msg += "\n━━━━━━━━━━━━━━━━━━━━\n";
                msg += "🌟 TOP 5 CÁ HIẾM (THEO SỐ LƯỢNG):\n";
                if (top5Rare.length === 0) {
                    msg += "• Chưa có dữ liệu cá hiếm.\n";
                } else {
                    for (let i = 0; i < top5Rare.length; i++) {
                        const u = top5Rare[i];
                        const medal = medals[i] || `${i + 1}.`;
                        msg += `${medal} ${u.name}: ✨ ${u.rareCount} con cá hiếm\n`;
                    }
                }

                msg += "\n━━━━━━━━━━━━━━━━━━━━\n";
                msg += "👉 Reply 1 để xem chi tiết Top 10 Cá To\n";
                msg += "👉 Reply 2 để xem chi tiết Top 10 Cá Hiếm";

                return api.sendMessage(msg, threadID, (error, info) => {
                    if (error || !info) return;
                    if (global.client && Array.isArray(global.client.handleReply)) {
                        global.client.handleReply.push({
                            type: "cauca_top_ca",
                            name: module.exports.config.name,
                            author: senderID,
                            messageID: info.messageID
                        });
                    }
                }, messageID);
            }

            // 5. TOÀN BỘ BẢNG XẾP HẠNG (TOP ALL)
            if (subType === 'all' || subType === 'tatca') {
                const top5Lv = topLevelList.slice(0, 5);
                const top5Big = topBigFishList.slice(0, 5);
                const top5Rare = topRareFishList.slice(0, 5);

                await Promise.all([
                    ...top5Lv.map(async u => { u.name = await fetchUserName(u.userID); }),
                    ...top5Big.map(async u => { u.name = await fetchUserName(u.userID); }),
                    ...top5Rare.map(async u => { u.name = await fetchUserName(u.userID); })
                ]);

                let msg = "📊 == BẢNG XẾP HẠNG TOÀN DIỆN CÂU CÁ == 📊\n━━━━━━━━━━━━━━━━━━━━\n";

                msg += "🌟 TOP 5 CẤP ĐỘ:\n";
                top5Lv.forEach((u, i) => {
                    msg += `${medals[i]} ${u.name} - Cấp ${u.level.toLocaleString('vi-VN')}\n`;
                });

                msg += "\n━━━━━━━━━━━━━━━━━━━━\n";
                msg += "⚖️ TOP 5 CÁ TO NHẤT:\n";
                if (top5Big.length === 0) msg += "• Chưa có dữ liệu\n";
                else {
                    top5Big.forEach((u, i) => {
                        msg += `${medals[i]} ${u.name}: 🐟 ${u.fish.name} (${u.fish.weight.toLocaleString('vi-VN')} kg)\n`;
                    });
                }

                msg += "\n━━━━━━━━━━━━━━━━━━━━\n";
                msg += "🌟 TOP 5 CÁ HIẾM:\n";
                if (top5Rare.length === 0) msg += "• Chưa có dữ liệu\n";
                else {
                    top5Rare.forEach((u, i) => {
                        msg += `${medals[i]} ${u.name}: ✨ ${u.rareCount} con\n`;
                    });
                }

                return api.sendMessage(msg, threadID, messageID);
            }

            // MENU MẶC ĐỊNH KHI GÕ "cauca top" HOẶC CHỌN 10
            let menuMsg = "🏆 == BẢNG XẾP HẠNG CÂU CÁ == 🏆\n━━━━━━━━━━━━━━━━━━━━\n";
            menuMsg += "1. 🌟 Top Cấp Độ (Level & EXP)\n";
            menuMsg += "2. ⚖️ Top Cá To Nhất (Kỷ lục cân nặng kg)\n";
            menuMsg += "3. 🌟 Top Cá Hiếm (Số lượng cá hiếm sở hữu)\n";
            menuMsg += "4. 🐟 Top Cá Tổng Hợp (Gồm cả cá to & cá hiếm)\n";
            menuMsg += "5. 📊 Xem toàn bộ bảng xếp hạng\n";
            menuMsg += "━━━━━━━━━━━━━━━━━━━━\n";
            menuMsg += "👉 Hãy reply tin nhắn này với số tương ứng (1 - 5).\n\n";
            menuMsg += "💡 Mẹo gõ lệnh nhanh:\n";
            menuMsg += "• cauca top lv : Xem Top Cấp độ\n";
            menuMsg += "• cauca top to : Xem Top Cá To Nhất\n";
            menuMsg += "• cauca top hiem : Xem Top Cá Hiếm\n";
            menuMsg += "• cauca top ca : Xem Top Cá";

            return api.sendMessage(menuMsg, threadID, (error, info) => {
                if (error || !info) return;
                if (global.client && Array.isArray(global.client.handleReply)) {
                    global.client.handleReply.push({
                        type: "cauca_top",
                        name: module.exports.config.name,
                        author: senderID,
                        messageID: info.messageID
                    });
                }
            }, messageID);
        }

        if (command === 'gacha') {
            const costPerBox = 250000000;
            let amountArg = args[1] ? args[1].toLowerCase() : '1';
            let amount = 1;

            if (amountArg === 'all') {
                amount = Math.floor(userMoney / costPerBox);
                if (amount < 1) {
                    return api.sendMessage(`❌ Bạn không đủ tiền để mua Hộp Charm Bí Ẩn! Cần ít nhất ${costPerBox.toLocaleString('vi-VN')}$, số dư hiện tại của bạn: ${userMoney.toLocaleString('vi-VN')}$.`, threadID, messageID);
                }
            } else {
                amount = parseInt(amountArg);
                if (isNaN(amount) || amount < 1) amount = 1;
            }

            const maxPerPurchase = 500;
            if (amount > maxPerPurchase) {
                return api.sendMessage(`⚠️ Mỗi lần mua tối đa ${maxPerPurchase} Hộp Charm để tránh quá tải!`, threadID, messageID);
            }

            const totalCost = costPerBox * amount;
            if (userMoney < totalCost) {
                return api.sendMessage(`❌ Bạn không đủ tiền! Mua ${amount} Hộp Charm Bí Ẩn cần ${totalCost.toLocaleString('vi-VN')}$, nhưng bạn chỉ có ${userMoney.toLocaleString('vi-VN')}$.`, threadID, messageID);
            }

            await Currencies.decreaseMoney(senderID, totalCost);

            let freshData = loadData();
            if (!freshData[senderID]) {
                freshData[senderID] = { inventory: [], rod: null, zone: null, charms: [], baits: {}, activeBait: null, ownedTraps: {}, deployedTraps: [], exp: 0, level: 1 };
            }
            if (!freshData[senderID].charms) freshData[senderID].charms = [];
            if (!freshData[senderID].baits) freshData[senderID].baits = {};
            baitDb.forEach(b => {
                if (freshData[senderID].baits[b.id] === undefined) freshData[senderID].baits[b.id] = 0;
            });

            // Hàm roll ngẫu nhiên 1 charm theo tỷ lệ
            const rollCharm = () => {
                let rng = Math.random() * 100;
                if (rng < 25) return 'c1';
                if (rng < 42) return 'c2';
                if (rng < 56) return 'c3';
                if (rng < 68) return 'c4';
                if (rng < 77) return 'c5';
                if (rng < 84) return 'c6';
                if (rng < 89.5) return 'c7';
                if (rng < 93.5) return 'c8';
                if (rng < 96.0) return 'c9';
                if (rng < 97.6) return 'c10';
                if (rng < 98.6) return 'c11';
                if (rng < 99.2) return 'c12';
                if (rng < 99.55) return 'c13';
                if (rng < 99.78) return 'c14';
                if (rng < 99.90) return 'c15';
                if (rng < 99.96) return 'c16';
                if (rng < 99.99) return 'c17';
                return 'c18';
            };

            if (amount === 1) {
                const charmId = rollCharm();
                const charmData = charmDb.find(c => c.id === charmId);
                freshData[senderID].charms.push(charmId);
                saveData(freshData);
                return api.sendMessage(`🎉 Chúc mừng! Bạn đã mở hộp và nhận được: ${charmData.name}\n- Tăng cá to: +${charmData.bonusBigFish}%\n- Giảm tỷ lệ đứt dây: -${charmData.bonusBreakReduce}%\n(Vào mục Quản lý Charm để gắn vào cần)`, threadID, messageID);
            } else {
                let counts = {};
                for (let i = 0; i < amount; i++) {
                    const charmId = rollCharm();
                    freshData[senderID].charms.push(charmId);
                    counts[charmId] = (counts[charmId] || 0) + 1;
                }
                saveData(freshData);

                let resultMsg = `🎉 MỞ THÀNH CÔNG ${amount} HỘP CHARM BÍ ẨN!\n💸 Chi phí: ${totalCost.toLocaleString('vi-VN')}$\n\n✨ KẾT QUẢ MỞ ĐƯỢC:\n`;
                charmDb.forEach(c => {
                    if (counts[c.id]) {
                        resultMsg += `• ${c.name}: x${counts[c.id]} cái (+${c.bonusBigFish}% cá to, -${c.bonusBreakReduce}% đứt dây)\n`;
                    }
                });
                resultMsg += `\n📦 Tất cả Charm đã được cất vào túi đồ.\n👉 Vào mục Quản lý Charm (menu 7) để gắn vào cần câu!`;
                return api.sendMessage(resultMsg, threadID, messageID);
            }
        }

        if (command === 'charm') {
            const sub = (args[1] || '').toLowerCase();

            if ((sub === 'gan' || sub === 'gan_page' || sub === 'thao') && !userState.rod) {
                return api.sendMessage("⚠️ Bạn chưa có cần câu để gắn hoặc tháo Charm! Hãy mua cần câu trước.", threadID, messageID);
            }

            // 1. GẮN CHARM VÀO CẦN (HỖ TRỢ GẮN 1 HOẶC NHIỀU CHARM CÙNG LÚC, HOẶC TỰ ĐỘNG GẮN CHARM XỊN NHẤT)
            if (sub === 'gan' || sub === 'gan_page') {
                const isPage = sub === 'gan_page' || (args[2] && (args[2].toLowerCase() === 'page' || args[2].toLowerCase() === 'trang'));
                let page = 1;
                if (sub === 'gan_page') page = parseInt(args[2]) || 1;
                else if (args[2] && (args[2].toLowerCase() === 'page' || args[2].toLowerCase() === 'trang')) page = parseInt(args[3]) || 1;

                if (args[2] && !isPage) {
                    if (!userState.rod.charms) userState.rod.charms = [];
                    const currentCharmCount = userState.rod.charms.length;
                    const maxSlots = (getRodInfo(userState.rod.id)?.maxCharmSlots) || 5;
                    const availableSlots = maxSlots - currentCharmCount;

                    if (availableSlots <= 0) {
                        return api.sendMessage(`⚠️ Cần câu của bạn đã gắn đầy ${maxSlots}/${maxSlots} khe Charm! Hãy tháo bớt Charm ('cauca charm thao') trước khi gắn thêm.`, threadID, messageID);
                    }

                    const rawInput = args.slice(2).join(' ').trim();
                    const tokens = rawInput.split(/[\s,]+/);

                    let charmsToAttach = [];

                    // TRƯỜNG HỢP 1: Tự động gắn Charm xịn nhất trong túi đồ (all / top / best)
                    if (tokens.length === 1 && (tokens[0].toLowerCase() === 'all' || tokens[0].toLowerCase() === 'top' || tokens[0].toLowerCase() === 'best')) {
                        if (!Array.isArray(userState.charms) || userState.charms.length === 0) {
                            return api.sendMessage("🎒 Bạn không có Charm nào trong túi đồ để gắn!", threadID, messageID);
                        }

                        // Sắp xếp các charm trong túi theo tier giảm dần (c18 -> c1)
                        const sortedUserCharms = [...userState.charms].sort((a, b) => {
                            const tierA = parseInt(a.replace('c', '')) || 0;
                            const tierB = parseInt(b.replace('c', '')) || 0;
                            return tierB - tierA;
                        });

                        charmsToAttach = sortedUserCharms.slice(0, availableSlots);
                    } else {
                        // TRƯỜNG HỢP 2: Phân tích danh sách ID hoặc ID + Số lượng (VD: c1 2 c2 3 hoặc c1 c2 c3 c4)
                        let i = 0;
                        while (i < tokens.length) {
                            const token = tokens[i].toLowerCase();
                            if (!token) { i++; continue; }

                            const cData = charmDb.find(c => c.id === token);
                            if (!cData) {
                                return api.sendMessage(`❌ ID Charm [${token}] không hợp lệ! Vui lòng chọn đúng ID từ c1 đến c18.`, threadID, messageID);
                            }

                            let qty = 1;
                            if (i + 1 < tokens.length && !isNaN(parseInt(tokens[i + 1])) && parseInt(tokens[i + 1]) > 0) {
                                qty = parseInt(tokens[i + 1]);
                                i++; // nhảy qua số lượng
                            }

                            for (let q = 0; q < qty; q++) {
                                charmsToAttach.push(token);
                            }
                            i++;
                        }
                    }

                    if (charmsToAttach.length === 0) {
                        return api.sendMessage("❌ Không tìm thấy Charm hợp lệ để gắn! Cú pháp: <ID> [số_lượng] (VD: c1 2 hoặc c1 c2 c3)", threadID, messageID);
                    }

                    if (charmsToAttach.length > availableSlots) {
                        return api.sendMessage(`⚠️ Cần câu của bạn hiện chỉ còn trống ${availableSlots}/${maxSlots} khe Charm! Bạn đang chọn gắn ${charmsToAttach.length} Charm, vui lòng giảm bớt.`, threadID, messageID);
                    }

                    // Đếm số lượng Charm trong túi
                    let userBagCounts = {};
                    (userState.charms || []).forEach(cId => {
                        userBagCounts[cId] = (userBagCounts[cId] || 0) + 1;
                    });

                    // Đếm số lượng yêu cầu
                    let reqCounts = {};
                    charmsToAttach.forEach(cId => {
                        reqCounts[cId] = (reqCounts[cId] || 0) + 1;
                    });

                    // Kiểm tra xem túi đồ có đủ số lượng cho từng loại không
                    for (const cId in reqCounts) {
                        const needed = reqCounts[cId];
                        const have = userBagCounts[cId] || 0;
                        if (have < needed) {
                            const cData = charmDb.find(c => c.id === cId);
                            return api.sendMessage(`❌ Bạn không có đủ Charm ${cData.name} trong túi! Cần ${needed} cái nhưng trong túi chỉ có ${have} cái.`, threadID, messageID);
                        }
                    }

                    // Tiến hành trừ Charm khỏi túi và gắn vào cần
                    let attachedListSummary = {};
                    charmsToAttach.forEach(cId => {
                        const bagIndex = userState.charms.indexOf(cId);
                        if (bagIndex !== -1) {
                            userState.charms.splice(bagIndex, 1);
                            userState.rod.charms.push(cId);
                            attachedListSummary[cId] = (attachedListSummary[cId] || 0) + 1;
                        }
                    });

                    if (userState.ownedRods && userState.rod && userState.rod.id) {
                        if (userState.ownedRods[String(userState.rod.id)]) {
                            userState.ownedRods[String(userState.rod.id)].charms = [...userState.rod.charms];
                        }
                    }

                    saveData(data);

                    let successMsg = `🎉 GẮN CHARM THÀNH CÔNG!\n━━━━━━━━━━━━━━━━━━━━\n`;
                    successMsg += `🎣 Cần câu hiện tại: [${userState.rod.charms.length}/5 khe]\n`;
                    successMsg += `✨ Các Charm vừa gắn vào cần:\n`;
                    for (const cId in attachedListSummary) {
                        const cData = charmDb.find(c => c.id === cId);
                        const count = attachedListSummary[cId];
                        successMsg += `• [${cId}] ${cData.name}: x${count} cái (+${cData.bonusBigFish * count}% cá to, -${cData.bonusBreakReduce * count}% đứt dây)\n`;
                    }
                    successMsg += `━━━━━━━━━━━━━━━━━━━━\n`;
                    successMsg += `👉 Gõ 'cauca xemcan' để xem chi tiết chỉ số cần câu!`;

                    return api.sendMessage(successMsg, threadID, messageID);
                } else {
                    if (!Array.isArray(userState.charms) || userState.charms.length === 0) {
                        return api.sendMessage("Bạn không có Charm nào trong túi. Hãy mua Hộp Charm ở menu chính nhé!", threadID, messageID);
                    }

                    let grouped = {};
                    userState.charms.forEach(cId => {
                        if (!grouped[cId]) grouped[cId] = 0;
                        grouped[cId]++;
                    });

                    const charmKeys = Object.keys(grouped);
                    const itemsPerPage = 15;
                    const totalPages = Math.ceil(charmKeys.length / itemsPerPage) || 1;
                    if (page < 1) page = 1;
                    if (page > totalPages) page = totalPages;

                    const startIndex = (page - 1) * itemsPerPage;
                    const pageKeys = charmKeys.slice(startIndex, startIndex + itemsPerPage);

                    const currentCharmCount = userState.rod && userState.rod.charms ? userState.rod.charms.length : 0;
                    const maxSlots = (userState.rod && getRodInfo(userState.rod.id)?.maxCharmSlots) || 5;
                    const freeSlots = maxSlots - currentCharmCount;

                    let msg = "🎒 == DANH SÁCH CHARM ĐANG CÓ == 🎒\n";
                    if (totalPages > 1) {
                        msg += `📄 Trang [${page}/${totalPages}] • Tổng ${charmKeys.length} loại Charm\n━━━━━━━━━━━━━━━━━━━━\n`;
                    }

                    pageKeys.forEach(cId => {
                        const cData = charmDb.find(c => c.id === cId);
                        msg += `[ ${cId} ] - ${cData ? cData.name : cId} : ${grouped[cId]} cái\n`;
                    });

                    msg += `━━━━━━━━━━━━━━━━━━━━\n`;
                    msg += `🎣 Khe Charm trên cần: ${currentCharmCount}/${maxSlots} (Còn trống ${freeSlots} khe)\n`;
                    msg += `👉 Hãy reply để gắn Charm:\n`;
                    msg += `• Gắn 1 cái: <ID> (VD: c1)\n`;
                    msg += `• Gắn nhiều cái: <ID> <Số_lượng> (VD: c1 3 hoặc c1 2 c2 2)\n`;
                    msg += `• Gắn theo danh sách ID: VD: c1 c2 c3\n`;
                    msg += `• Tự động gắn Charm xịn nhất: reply 'all' hoặc 'top'\n`;
                    if (totalPages > 1) {
                        msg += `👉 Reply 'next' (hoặc 'n') / 'prev' (hoặc 'p') để chuyển trang\n👉 Hoặc reply 'page <số>' để chuyển nhanh`;
                    }

                    return api.sendMessage(msg, threadID, (error, info) => {
                        if (error || !info) return;
                        global.client.handleReply.push({
                            type: "cauca_charm_gan",
                            name: module.exports.config.name,
                            author: senderID,
                            messageID: info.messageID,
                            page: page,
                            totalPages: totalPages
                        });
                    });
                }
            }

            // 2. THÁO CHARM KHỎI CẦN (HỖ TRỢ THÁO 1, NHIỀU, HOẶC THÁO TẤT CẢ 'all')
            if (sub === 'thao') {
                if (!userState.rod.charms || userState.rod.charms.length === 0) {
                    return api.sendMessage("Cần câu của bạn hiện chưa gắn Charm nào!", threadID, messageID);
                }

                if (args[2]) {
                    const rawInput = args.slice(2).join(' ').trim();
                    const tokens = rawInput.split(/[\s,]+/);

                    // THÁO TOÀN BỘ: cauca charm thao all
                    if (tokens.length === 1 && (tokens[0].toLowerCase() === 'all' || tokens[0].toLowerCase() === 'het')) {
                        const removedCharms = [...userState.rod.charms];
                        userState.charms.push(...removedCharms);
                        userState.rod.charms = [];

                        if (userState.ownedRods && userState.rod && userState.rod.id) {
                            if (userState.ownedRods[String(userState.rod.id)]) {
                                userState.ownedRods[String(userState.rod.id)].charms = [];
                            }
                        }
                        saveData(data);

                        let summary = {};
                        removedCharms.forEach(cId => { summary[cId] = (summary[cId] || 0) + 1; });
                        let thaoMsg = `✅ ĐÃ THÁO TOÀN BỘ ${removedCharms.length} CHARM KHỎI CẦN CÂU!\n━━━━━━━━━━━━━━━━━━━━\n`;
                        for (const cId in summary) {
                            const cData = charmDb.find(c => c.id === cId);
                            thaoMsg += `• ${cData ? cData.name : cId}: x${summary[cId]} cái\n`;
                        }
                        thaoMsg += `━━━━━━━━━━━━━━━━━━━━\n📦 Tất cả Charm đã được cất an toàn vào túi đồ!`;
                        return api.sendMessage(thaoMsg, threadID, messageID);
                    }

                    // THÁO THEO DANH SÁCH HOẶC SỐ LƯỢNG
                    let charmsToRemove = [];
                    let i = 0;
                    while (i < tokens.length) {
                        const token = tokens[i].toLowerCase();
                        if (!token) { i++; continue; }

                        const cData = charmDb.find(c => c.id === token);
                        if (!cData) {
                            return api.sendMessage(`❌ ID Charm [${token}] không hợp lệ! Vui lòng dùng đúng ID từ c1 đến c18.`, threadID, messageID);
                        }

                        let qty = 1;
                        if (i + 1 < tokens.length && !isNaN(parseInt(tokens[i + 1])) && parseInt(tokens[i + 1]) > 0) {
                            qty = parseInt(tokens[i + 1]);
                            i++;
                        }

                        for (let q = 0; q < qty; q++) {
                            charmsToRemove.push(token);
                        }
                        i++;
                    }

                    let rodCounts = {};
                    userState.rod.charms.forEach(cId => { rodCounts[cId] = (rodCounts[cId] || 0) + 1; });

                    let reqCounts = {};
                    charmsToRemove.forEach(cId => { reqCounts[cId] = (reqCounts[cId] || 0) + 1; });

                    for (const cId in reqCounts) {
                        const needed = reqCounts[cId];
                        const have = rodCounts[cId] || 0;
                        if (have < needed) {
                            const cData = charmDb.find(c => c.id === cId);
                            return api.sendMessage(`❌ Cần câu của bạn không gắn đủ Charm ${cData.name} để tháo! (Đang gắn: ${have}, yêu cầu tháo: ${needed})`, threadID, messageID);
                        }
                    }

                    let summary = {};
                    charmsToRemove.forEach(cId => {
                        const idx = userState.rod.charms.indexOf(cId);
                        if (idx !== -1) {
                            userState.rod.charms.splice(idx, 1);
                            userState.charms.push(cId);
                            summary[cId] = (summary[cId] || 0) + 1;
                        }
                    });

                    if (userState.ownedRods && userState.rod && userState.rod.id) {
                        if (userState.ownedRods[String(userState.rod.id)]) {
                            userState.ownedRods[String(userState.rod.id)].charms = [...userState.rod.charms];
                        }
                    }
                    saveData(data);

                    let thaoMsg = `✅ ĐÃ THÁO THÀNH CÔNG ${charmsToRemove.length} CHARM VỀ TÚI ĐỒ!\n━━━━━━━━━━━━━━━━━━━━\n`;
                    for (const cId in summary) {
                        const cData = charmDb.find(c => c.id === cId);
                        thaoMsg += `• ${cData ? cData.name : cId}: x${summary[cId]} cái\n`;
                    }
                    thaoMsg += `━━━━━━━━━━━━━━━━━━━━\n🎣 Khe Charm trên cần còn lại: ${userState.rod.charms.length}/${(getRodInfo(userState.rod.id)?.maxCharmSlots) || 5}`;
                    return api.sendMessage(thaoMsg, threadID, messageID);
                } else {
                    let msg = "🎣 == CHARM ĐANG GẮN TRÊN CẦN == 🎣\n";

                    let grouped = {};
                    userState.rod.charms.forEach(cId => {
                        if (!grouped[cId]) grouped[cId] = 0;
                        grouped[cId]++;
                    });

                    for (let cId in grouped) {
                        const cData = charmDb.find(c => c.id === cId);
                        msg += `[ ${cId} ] - ${cData.name} : ${grouped[cId]} cái\n`;
                    }

                    msg += `━━━━━━━━━━━━━━━━━━━━\n`;
                    msg += "👉 Hãy reply:\n";
                    msg += "• Tháo 1 cái: <ID> (VD: c1)\n";
                    msg += "• Tháo nhiều cái: <ID> <Số_lượng> (VD: c1 2 hoặc c1 c2)\n";
                    msg += "• Tháo tất cả: reply 'all'";
                    return api.sendMessage(msg, threadID, (error, info) => {
                        if (error || !info) return;
                        global.client.handleReply.push({ type: "cauca_charm_thao", name: module.exports.config.name, author: senderID, messageID: info.messageID });
                    });
                }
            }

            // 3. GHÉP CHARM (LUYỆN HÓA 10 CHARM GIỐNG NHAU LÊN BẬC CAO HƠN)
            if (sub === 'ghep' || sub === 'ghep_page' || sub === 'fuse' || sub === 'upgrade') {
                const isPage = sub === 'ghep_page' || (args[2] && (args[2].toLowerCase() === 'page' || args[2].toLowerCase() === 'trang'));
                let page = 1;
                if (sub === 'ghep_page') page = parseInt(args[2]) || 1;
                else if (args[2] && (args[2].toLowerCase() === 'page' || args[2].toLowerCase() === 'trang')) page = parseInt(args[3]) || 1;

                if (args[2] && !isPage) {
                    const targetCharmId = args[2].toLowerCase();
                    const targetData = charmDb.find(c => c.id === targetCharmId);
                    if (!targetData) return api.sendMessage(`❌ ID Charm [${targetCharmId}] không hợp lệ! Vui lòng chọn từ c1 đến c17.`, threadID, messageID);
                    if (targetCharmId === 'c18') return api.sendMessage(`⚠️ ${targetData.name} đã là cấp độ tối cao (Vô Địch), không thể ghép lên thêm bậc nào nữa!`, threadID, messageID);

                    const ownedCount = (userState.charms || []).filter(cId => cId === targetCharmId).length;
                    if (ownedCount < 10) {
                        return api.sendMessage(`❌ Bạn không đủ Charm ${targetData.name} để ghép! Bạn hiện có ${ownedCount}/10 cái (cần tối thiểu 10 cái cùng loại cho 1 lần ghép).`, threadID, messageID);
                    }

                    const maxTimes = Math.floor(ownedCount / 10);
                    let fuseTimes = 1;
                    let amountArg = args[3] ? args[3].toLowerCase() : '1';
                    if (amountArg === 'all') {
                        fuseTimes = maxTimes;
                    } else {
                        fuseTimes = parseInt(amountArg);
                        if (isNaN(fuseTimes) || fuseTimes < 1) fuseTimes = 1;
                        if (fuseTimes > maxTimes) {
                            return api.sendMessage(`❌ Bạn chỉ có đủ ${ownedCount} cái ${targetData.name}, tối đa chỉ ghép được ${maxTimes} lần!`, threadID, messageID);
                        }
                    }

                    if (fuseTimes > 100) {
                        return api.sendMessage("⚠️ Mỗi lần ghép tối đa 100 lượt để tránh quá tải tin nhắn!", threadID, messageID);
                    }

                    // Trừ 10 charm cho mỗi lượt ghép
                    let removeNeed = fuseTimes * 10;
                    for (let i = userState.charms.length - 1; i >= 0 && removeNeed > 0; i--) {
                        if (userState.charms[i] === targetCharmId) {
                            userState.charms.splice(i, 1);
                            removeNeed--;
                        }
                    }

                    const currentTier = parseInt(targetCharmId.replace('c', ''));
                    let successRate = 75;
                    if (currentTier <= 5) successRate = 75;
                    else if (currentTier <= 10) successRate = 60;
                    else if (currentTier <= 15) successRate = 45;
                    else successRate = 30; // c16, c17

                    let successCount = 0;
                    let failCount = 0;
                    let resultCharms = {};
                    let jumpStats = { jump1: 0, jump2: 0, jump3: 0 };

                    for (let t = 0; t < fuseTimes; t++) {
                        const isSuccess = (Math.random() * 100) < successRate;
                        if (isSuccess) {
                            successCount++;
                            const rngJump = Math.random() * 100;
                            let jump = 1;
                            if (rngJump < 60) {
                                jump = 1;
                                jumpStats.jump1++;
                            } else if (rngJump < 90) {
                                jump = 2;
                                jumpStats.jump2++;
                            } else {
                                jump = 3;
                                jumpStats.jump3++;
                            }
                            const newTier = Math.min(18, currentTier + jump);
                            const newCharmId = 'c' + newTier;
                            userState.charms.push(newCharmId);
                            resultCharms[newCharmId] = (resultCharms[newCharmId] || 0) + 1;
                        } else {
                            failCount++;
                        }
                    }

                    saveData(data);

                    let resMsg = `🔮 ═══ KẾT QUẢ GHÉP CHARM ═══ 🔮\n`;
                    resMsg += `📦 Nguyên liệu: ${fuseTimes * 10}x ${targetData.name} (${fuseTimes} lượt ghép)\n`;
                    resMsg += `🎯 Tỷ lệ thành công cơ bản: ${successRate}%\n━━━━━━━━━━━━━━━━━━━━\n`;
                    resMsg += `✅ Thành công: ${successCount}/${fuseTimes} lượt\n`;
                    resMsg += `❌ Thất bại (Xịt): ${failCount}/${fuseTimes} lượt\n`;

                    if (successCount > 0) {
                        resMsg += `\n✨ CHARM MỚI NHẬN ĐƯỢC:\n`;
                        for (const resId in resultCharms) {
                            const cInfo = charmDb.find(c => c.id === resId);
                            const count = resultCharms[resId];
                            const tierDiff = parseInt(resId.replace('c', '')) - currentTier;
                            let jumpTag = tierDiff > 1 ? ` (🚀 Nhảy vọt +${tierDiff} bậc!)` : '';
                            resMsg += `• [${resId}] ${cInfo.name}: x${count} cái${jumpTag}\n`;
                            resMsg += `   └ 🐟 +${cInfo.bonusBigFish}% cá to • 🛡️ -${cInfo.bonusBreakReduce}% đứt dây\n`;
                        }
                        if (jumpStats.jump3 > 0) {
                            resMsg += `\n💥 BẠO KÍCH: Có ${jumpStats.jump3} lần Đại May Mắn nhảy vọt +3 bậc!\n`;
                        } else if (jumpStats.jump2 > 0) {
                            resMsg += `\n🌟 MAY MẮN: Có ${jumpStats.jump2} lần May Mắn nhảy vọt +2 bậc!\n`;
                        }
                    } else {
                        resMsg += `\n💨 Thật đáng tiếc! Toàn bộ nguyên liệu nung ghép đã bị vỡ vụn xịt hết!\n💡 Chúc bạn may mắn hơn ở lần ghép tiếp theo nhé!`;
                    }
                    resMsg += `━━━━━━━━━━━━━━━━━━━━\n`;
                    resMsg += `👉 Charm mới đã được lưu vào túi đồ (Vào 'cauca charm' để kiểm tra hoặc gắn vào cần).`;
                    return api.sendMessage(resMsg, threadID, messageID);
                } else {
                    let grouped = {};
                    (userState.charms || []).forEach(cId => {
                        grouped[cId] = (grouped[cId] || 0) + 1;
                    });

                    const charmKeys = charmDb.filter(c => c.id !== 'c18' && (grouped[c.id] || 0) > 0).map(c => c.id);

                    if (charmKeys.length === 0) {
                        return api.sendMessage("🎒 Bạn không có Charm nào có thể ghép trong túi đồ! (Cần có ít nhất 10 Charm cùng loại từ c1 đến c17).\n👉 Hãy mở thêm Hộp Charm Bí Ẩn ('cauca gacha') hoặc ghé Chợ Charm ('cauca cho') nhé.", threadID, messageID);
                    }

                    const itemsPerPage = 15;
                    const totalPages = Math.ceil(charmKeys.length / itemsPerPage) || 1;
                    if (page < 1) page = 1;
                    if (page > totalPages) page = totalPages;

                    const startIndex = (page - 1) * itemsPerPage;
                    const pageKeys = charmKeys.slice(startIndex, startIndex + itemsPerPage);

                    let listMsg = `🔮 ═══ [ GHÉP CHARM (LUYỆN HÓA) ] ═══ 🔮\n`;
                    listMsg += `📄 Trang [${page}/${totalPages}] • Tổng ${charmKeys.length} loại Charm trong túi\n━━━━━━━━━━━━━━━━━━━━\n`;

                    pageKeys.forEach(cId => {
                        const cData = charmDb.find(c => c.id === cId);
                        const count = grouped[cId] || 0;
                        const tier = parseInt(cId.replace('c', ''));
                        let rate = tier <= 5 ? 75 : (tier <= 10 ? 60 : (tier <= 15 ? 45 : 30));
                        let canFuseTimes = Math.floor(count / 10);
                        let status = canFuseTimes > 0 ? `✅ ĐỦ GHÉP ${canFuseTimes} LẦN (Dư ${count % 10} cái)` : `❌ Chưa đủ (${count}/10 cái)`;

                        listMsg += `[ ${cId} ] ${cData.name}\n`;
                        listMsg += `   └ Có: ${count} cái • Tỷ lệ lên: ${rate}% • ${status}\n`;
                    });

                    listMsg += `━━━━━━━━━━━━━━━━━━━━\n`;
                    listMsg += `🎲 Quy tắc: 10 Charm cùng loại ➔ 1 lượt ghép\n`;
                    listMsg += `✨ Khi thành công: 60% lên +1 bậc | 30% nhảy +2 bậc | 10% bạo kích +3 bậc!\n`;
                    listMsg += `👉 Reply: <ID_Charm> [số_lần|all] để ghép (VD: ${pageKeys[0]} 1 hoặc ${pageKeys[0]} all)\n`;
                    if (totalPages > 1) {
                        listMsg += `👉 Reply 'next' (hoặc 'n') / 'prev' (hoặc 'p') để chuyển trang\n`;
                        listMsg += `👉 Hoặc reply 'page <số>' để chuyển nhanh`;
                    }

                    return api.sendMessage(listMsg, threadID, (error, info) => {
                        if (error || !info) return;
                        global.client.handleReply.push({
                            type: "cauca_charm_ghep",
                            name: module.exports.config.name,
                            author: senderID,
                            messageID: info.messageID,
                            page: page,
                            totalPages: totalPages
                        });
                    });
                }
            }

            // 4. BÁN CHARM (CHUYỂN TIẾP SANG CHỢ ĐĂNG BÁN)
            if (sub === 'ban' || sub === 'sell' || sub === 'dang') {
                return module.exports.run({ event, api, args: ['cho', 'ban', ...args.slice(2)], Currencies, Users });
            }

            // 5. MENU CHÍNH QUẢN LÝ CHARM
            let msg = "✨ == QUẢN LÝ CHARM == ✨\n";
            const rodCharmsCount = userState.rod && userState.rod.charms ? userState.rod.charms.length : 0;
            msg += `Số charm đang gắn trên cần: ${rodCharmsCount}/5\n`;
            msg += `Số charm trong túi: ${(userState.charms || []).length}\n\n`;
            msg += "1. Gắn Charm vào cần\n";
            msg += "2. Tháo Charm khỏi cần\n";
            msg += "3. 🔮 Ghép Charm (Dùng 10 Charm giống nhau để nâng cấp • Nhảy 2-3 bậc)\n";
            msg += "4. 🏪 Xem Chợ Charm (Mua bán trao đổi Charm giữa người chơi)\n";
            msg += "5. 🏷️ Đăng bán Charm lên Chợ (Chọn Charm từ túi & đặt giá bán)\n\n";
            msg += "👉 Hãy reply số (1 - 5) để chọn thao tác.";
            return api.sendMessage(msg, threadID, (error, info) => {
                if (error || !info) return;
                global.client.handleReply.push({ type: "cauca_charm", name: module.exports.config.name, author: senderID, messageID: info.messageID });
            });
        }

        if (command === 'shopmoi') {
            const itemsPerPage = 15;
            const totalPages = Math.ceil(baitDb.length / itemsPerPage) || 1;
            let page = parseInt(args[1]) || 1;
            if (page < 1) page = 1;
            if (page > totalPages) page = totalPages;

            const startIndex = (page - 1) * itemsPerPage;
            const pageItems = baitDb.slice(startIndex, startIndex + itemsPerPage);

            const baitIcons = {
                'b1': '🌾', 'b2': '🪱', 'b3': '🦐', 'b4': '🥣', 'b5': '🐟',
                'b6': '💧', 'b7': '👁️', 'b8': '🥚', 'b9': '🌟', 'b10': '🦄',
                'b11': '💊', 'b12': '🍎', 'b13': '🌌', 'b14': '🌳', 'b15': '🔥',
                'b16': '🌿', 'b17': '🩸', 'b18': '🔮'
            };

            let msg = `🐛 ─── [ SHOP MỒI CÂU ] ─── 🐛\n`;
            msg += `📄 Trang [${page}/${totalPages}] • Tổng ${baitDb.length} loại mồi\n━━━━━━━━━━━━━━━━━━━━\n`;

            pageItems.forEach(b => {
                const icon = baitIcons[b.id] || '🐛';
                msg += `[${b.id}] ${icon} ${b.name}\n`;
                msg += `   └ 💰 ${b.price.toLocaleString('vi-VN')}$ • 🐟 +${b.bonusBigFish}% cá to\n`;
            });

            msg += `━━━━━━━━━━━━━━━━━━━━\n`;
            msg += `👉 Reply: <ID_Mồi> [Số_lượng] để mua (vd: ${pageItems[0].id} 10)\n`;
            if (totalPages > 1) {
                msg += `👉 Reply 'next' (hoặc 'n') / 'prev' (hoặc 'p') để chuyển trang\n`;
                msg += `👉 Hoặc reply 'page <số>' để chuyển nhanh`;
            }

            return api.sendMessage(msg, threadID, (error, info) => {
                if (error || !info) return;
                global.client.handleReply.push({
                    type: "cauca_shopmoi",
                    name: module.exports.config.name,
                    author: senderID,
                    messageID: info.messageID,
                    page: page,
                    totalPages: totalPages
                });
            });
        }

        if (command === 'muamoi') {
            const baitId = args[1];
            let amount = parseInt(args[2]);
            if (isNaN(amount) || amount < 1) amount = 1;

            const baitData = baitDb.find(b => b.id === baitId);
            if (!baitData) return api.sendMessage("ID Mồi câu không hợp lệ.", threadID, messageID);

            const totalCost = baitData.price * amount;
            if (userMoney < totalCost) return api.sendMessage(`Bạn không đủ tiền, cần ${totalCost.toLocaleString('vi-VN')}$ cho ${amount} ${baitData.name}`, threadID, messageID);

            await Currencies.decreaseMoney(senderID, totalCost);
            if (userState.baits[baitId] === undefined) userState.baits[baitId] = 0;
            userState.baits[baitId] += amount;
            saveData(data);
            return api.sendMessage(`✅ Bạn đã mua thành công ${amount} ${baitData.name} với giá ${totalCost.toLocaleString('vi-VN')}$!`, threadID, messageID);
        }

        if (command === 'ganmoi') {
            if (!userState.rod) return api.sendMessage("⚠️ Bạn chưa có cần câu để quản lý mồi câu! Vui lòng mua cần câu trước.", threadID, messageID);
            if (args[1] === 'gan' || args[1] === 'gan_page') {
                const isPage = args[1] === 'gan_page' || (args[2] && (args[2].toLowerCase() === 'page' || args[2].toLowerCase() === 'trang'));
                let page = 1;
                if (args[1] === 'gan_page') page = parseInt(args[2]) || 1;
                else if (args[2] && (args[2].toLowerCase() === 'page' || args[2].toLowerCase() === 'trang')) page = parseInt(args[3]) || 1;

                if (args[2] && !isPage) {
                    const baitId = args[2].toLowerCase();
                    if (!baitDb.find(b => b.id === baitId)) return api.sendMessage("ID Mồi câu không hợp lệ.", threadID, messageID);
                    if (!userState.baits[baitId] || userState.baits[baitId] <= 0) return api.sendMessage("Bạn đã hết loại mồi này!", threadID, messageID);

                    userState.activeBait = baitId;
                    saveData(data);
                    const baitName = baitDb.find(b => b.id === baitId).name;
                    return api.sendMessage(`✅ Đã gắn ${baitName} vào lưỡi câu! Mồi sẽ tự động tiêu hao sau mỗi lần câu.`, threadID, messageID);
                } else {
                    let availableBaits = baitDb.filter(b => userState.baits[b.id] > 0);
                    if (availableBaits.length === 0) return api.sendMessage("Bạn không có mồi nào trong túi!", threadID, messageID);

                    const itemsPerPage = 15;
                    const totalPages = Math.ceil(availableBaits.length / itemsPerPage) || 1;
                    if (page < 1) page = 1;
                    if (page > totalPages) page = totalPages;

                    const startIndex = (page - 1) * itemsPerPage;
                    const pageBaits = availableBaits.slice(startIndex, startIndex + itemsPerPage);

                    let msg = "🪝 == CHỌN MỒI CÂU ĐỂ GẮN == 🪝\n";
                    if (totalPages > 1) {
                        msg += `📄 Trang [${page}/${totalPages}] • Tổng ${availableBaits.length} loại mồi\n━━━━━━━━━━━━━━━━━━━━\n`;
                    }
                    msg += "Mồi trong túi:\n";

                    pageBaits.forEach(b => {
                        msg += `[ ${b.id} ] - ${b.name}: ${userState.baits[b.id]} mồi\n`;
                    });

                    msg += "\n👉 Hãy reply (phản hồi) tin nhắn này bằng ID Mồi câu (vd: b1) để gắn.";
                    if (totalPages > 1) {
                        msg += "\n👉 Reply 'next' (hoặc 'n') / 'prev' (hoặc 'p') để chuyển trang\n👉 Hoặc reply 'page <số>' để chuyển nhanh";
                    }

                    return api.sendMessage(msg, threadID, (error, info) => {
                        if (error || !info) return;
                        global.client.handleReply.push({
                            type: "cauca_ganmoi_gan",
                            name: module.exports.config.name,
                            author: senderID,
                            messageID: info.messageID,
                            page: page,
                            totalPages: totalPages
                        });
                    });
                }
            }

            if (args[1] === 'thao') {
                if (!userState.activeBait) return api.sendMessage("Bạn đang không sử dụng mồi câu nào!", threadID, messageID);
                userState.activeBait = null;
                saveData(data);
                return api.sendMessage(`✅ Đã tháo mồi câu hiện tại. Bạn đang câu chay!`, threadID, messageID);
            }

            let msg = "✨ == QUẢN LÝ MỒI CÂU == ✨\n";
            msg += `Mồi đang sử dụng: ${userState.activeBait ? baitDb.find(b => b.id === userState.activeBait).name : 'Không có (Câu chay)'}\n\n`;
            msg += "1. Gắn Mồi vào cần\n";
            msg += "2. Tháo Mồi khỏi cần\n\n";
            msg += "👉 Hãy reply 1 hoặc 2 để chọn thao tác.";
            return api.sendMessage(msg, threadID, (error, info) => {
                if (error || !info) return;
                global.client.handleReply.push({ type: "cauca_ganmoi", name: module.exports.config.name, author: senderID, messageID: info.messageID });
            });
        }

        if (command === 'shopbay') {
            const itemsPerPage = 15;
            const totalPages = Math.ceil(trapDb.length / itemsPerPage) || 1;
            let page = parseInt(args[1]) || 1;
            if (page < 1) page = 1;
            if (page > totalPages) page = totalPages;

            const startIndex = (page - 1) * itemsPerPage;
            const pageItems = trapDb.slice(startIndex, startIndex + itemsPerPage);

            const trapIcons = {
                't1': '🎋', 't2': '🕸️', 't3': '⛓️', 't4': '🧲'
            };

            let msg = `🕸️ ─── [ SHOP BẪY CÁ ] ─── 🕸️\n`;
            msg += `📄 Trang [${page}/${totalPages}] • Dùng vĩnh viễn không hỏng\n━━━━━━━━━━━━━━━━━━━━\n`;

            pageItems.forEach(t => {
                const icon = trapIcons[t.id] || '🕸️';
                msg += `[${t.id}] ${icon} ${t.name}\n`;
                msg += `   └ 💰 ${t.price.toLocaleString('vi-VN')}$ • 🐟 ${t.minCatch}-${t.maxCatch} con • 🌟 +${t.rareBonus}% hiếm\n`;
            });

            msg += `━━━━━━━━━━━━━━━━━━━━\n`;
            msg += `👉 Reply: <ID_Bẫy> [Số_lượng] để mua (vd: ${pageItems[0].id} 1)\n`;
            if (totalPages > 1) {
                msg += `👉 Reply 'next' (hoặc 'n') / 'prev' (hoặc 'p') để chuyển trang\n`;
                msg += `👉 Hoặc reply 'page <số>' để chuyển nhanh`;
            }

            return api.sendMessage(msg, threadID, (error, info) => {
                if (error || !info) return;
                global.client.handleReply.push({
                    type: "cauca_shopbay",
                    name: module.exports.config.name,
                    author: senderID,
                    messageID: info.messageID,
                    page: page,
                    totalPages: totalPages
                });
            });
        }

        if (command === 'muabay') {
            const trapId = args[1];
            let amount = parseInt(args[2]);
            if (isNaN(amount) || amount < 1) amount = 1;

            const trapData = trapDb.find(t => t.id === trapId);
            if (!trapData) return api.sendMessage("ID Bẫy không hợp lệ.", threadID, messageID);

            const totalCost = trapData.price * amount;
            if (userMoney < totalCost) return api.sendMessage(`Bạn không đủ tiền, cần ${totalCost}$ cho ${amount} ${trapData.name}`, threadID, messageID);

            await Currencies.decreaseMoney(senderID, totalCost);
            if (userState.ownedTraps[trapId] === undefined) userState.ownedTraps[trapId] = 0;
            userState.ownedTraps[trapId] += amount;
            saveData(data);
            return api.sendMessage(`✅ Bạn đã mua thành công ${amount} ${trapData.name} với giá ${totalCost}$!`, threadID, messageID);
        }

        if (command === 'quanlybay') {
            if (!userState.zone) return api.sendMessage("⚠️ Bạn cần chọn Khu Vực trước khi đặt bẫy (Vào menu chính chọn 6)!", threadID, messageID);

            const maxTraps = Math.min(25, 3 + Math.floor((userState.level || 1) / 10));
            let msg = `🕸️ == TRẠNG THÁI BẪY (Tối đa ${maxTraps} bẫy) == 🕸️\n\n`;

            let canHarvest = false;
            const now = Date.now();
            if (userState.deployedTraps.length === 0) {
                msg += "Trống: Bạn chưa đặt cái bẫy nào.\n\n";
            } else {
                userState.deployedTraps.forEach((trap, i) => {
                    const tData = trapDb.find(t => t.id === trap.trapId);
                    const bData = baitDb.find(b => b.id === trap.baitId);
                    const elapsedMins = (now - trap.time) / (1000 * 60);

                    if (elapsedMins >= 30) {
                        msg += `[Slot ${i + 1}] ${tData.name} + ${bData.name}: ✅ ĐÃ XONG (Sẵn sàng thu hoạch)\n`;
                        canHarvest = true;
                    } else {
                        const leftMins = Math.ceil(30 - elapsedMins);
                        msg += `[Slot ${i + 1}] ${tData.name} + ${bData.name}: ⏳ Đang chờ (${leftMins} phút nữa)\n`;
                    }
                });
                msg += "\n";
            }

            msg += "📦 Bẫy đang có trong túi:\n";
            let hasAnyTrap = false;
            trapDb.forEach(t => {
                if (userState.ownedTraps[t.id] > 0) {
                    msg += `- ${t.id}: ${t.name} (Còn ${userState.ownedTraps[t.id]} cái)\n`;
                    hasAnyTrap = true;
                }
            });
            if (!hasAnyTrap) msg += "- Không có bẫy nào rảnh.\n";

            msg += "🐛 Mồi đang có:\n";
            baitDb.forEach(b => {
                if (userState.baits[b.id] > 0) {
                    msg += `- ${b.id}: ${b.name} (Còn ${userState.baits[b.id]})\n`;
                }
            });

            if (canHarvest) {
                msg += "\n👉 Hãy reply 'thu' để tiến hành thu hoạch tất cả bẫy đã xong!";
            } else if (userState.deployedTraps.length < maxTraps && hasAnyTrap) {
                msg += "\n👉 Để đặt bẫy mới, hãy reply cú pháp: <ID_Bẫy> <ID_Mồi> [số lượng|all]\nVí dụ: t1 b1 3 hoặc t1 b1 all";
            }

            return api.sendMessage(msg, threadID, (error, info) => {
                if (error || !info) return;
                global.client.handleReply.push({
                    type: "cauca_quanlybay",
                    name: module.exports.config.name,
                    author: senderID,
                    messageID: info.messageID
                });
            });
        }

        if (command === 'datbay') {
            const trapId = args[1];
            const baitId = args[2];
            let amountArg = args[3] ? args[3].toLowerCase() : '1';

            const maxTraps = Math.min(25, 3 + Math.floor((userState.level || 1) / 10));
            let availableSlots = maxTraps - userState.deployedTraps.length;

            if (availableSlots <= 0) return api.sendMessage(`Bạn đã đặt tối đa ${maxTraps} bẫy ở cấp độ hiện tại!`, threadID, messageID);

            const trapData = trapDb.find(t => t.id === trapId);
            const baitData = baitDb.find(b => b.id === baitId);

            if (!trapData || !baitData) return api.sendMessage("ID bẫy hoặc ID mồi không hợp lệ! Vui lòng dùng đúng ID như t1, b1...", threadID, messageID);

            const ownedTraps = userState.ownedTraps[trapId] || 0;
            const ownedBaits = userState.baits[baitId] || 0;

            if (ownedTraps <= 0) return api.sendMessage("Bạn không có Bẫy này trong túi! (Hoặc đang bận đem đi đặt hết rồi)", threadID, messageID);
            if (ownedBaits <= 0) return api.sendMessage("Bạn không có đủ loại Mồi này!", threadID, messageID);

            let placeCount = 1;
            if (amountArg === 'all') {
                placeCount = Math.min(availableSlots, ownedTraps, ownedBaits);
            } else {
                placeCount = parseInt(amountArg);
                if (isNaN(placeCount) || placeCount < 1) placeCount = 1;
                if (placeCount > availableSlots) return api.sendMessage(`Bạn chỉ có thể đặt thêm tối đa ${availableSlots} bẫy nữa!`, threadID, messageID);
                if (placeCount > ownedTraps) return api.sendMessage(`Bạn chỉ còn ${ownedTraps} bẫy loại này!`, threadID, messageID);
                if (placeCount > ownedBaits) return api.sendMessage(`Bạn chỉ còn ${ownedBaits} mồi loại này!`, threadID, messageID);
            }

            userState.ownedTraps[trapId] -= placeCount;
            userState.baits[baitId] -= placeCount;

            for (let i = 0; i < placeCount; i++) {
                userState.deployedTraps.push({
                    trapId: trapId,
                    baitId: baitId,
                    time: Date.now()
                });
            }

            saveData(data);
            return api.sendMessage(`✅ Đã đặt thành công ${placeCount} bẫy ${trapData.name} với ${baitData.name} tại khu vực ${zones.find(z => z.id === userState.zone).name}.\nHãy quay lại thu hoạch sau 30 phút nữa!`, threadID, messageID);
        }

        if (command === 'thubay') {
            let harvestedCount = 0;
            const now = Date.now();
            let totalFishCaught = 0;

            const zoneInfo = zones.find(z => z.id === (userState.zone || '1'));

            // Lặp từ dưới lên trên để dễ xóa phần tử
            for (let i = userState.deployedTraps.length - 1; i >= 0; i--) {
                const trap = userState.deployedTraps[i];
                if (now - trap.time >= 30 * 60 * 1000) {
                    // Đã đủ giờ
                    const trapData = trapDb.find(t => t.id === trap.trapId);
                    const baitData = baitDb.find(b => b.id === trap.baitId);

                    // Thu lại bẫy vào túi
                    if (userState.ownedTraps[trap.trapId] === undefined) userState.ownedTraps[trap.trapId] = 0;
                    userState.ownedTraps[trap.trapId] += 1;

                    // Sinh ngẫu nhiên số lượng cá từ bẫy
                    const catchNum = Math.floor(Math.random() * (trapData.maxCatch - trapData.minCatch + 1)) + trapData.minCatch;
                    totalFishCaught += catchNum;

                    for (let j = 0; j < catchNum; j++) {
                        const randomFish = fishes[Math.floor(Math.random() * fishes.length)];
                        let baseRng = Math.random();
                        let weight = (-Math.log(1 - baseRng)) * 2 * zoneInfo.fishWeightMultiplier;

                        // Buff độ hiếm/độ to từ trap + bait
                        const bigFishModifier = (trapData.rareBonus + (baitData ? baitData.bonusBigFish : 0)) / 100;
                        weight = weight * (1 + bigFishModifier);
                        if (weight < 0.1) weight = 0.1;

                        const finalWeight = parseFloat(weight.toFixed(2));
                        userState.inventory.push({
                            name: randomFish.name,
                            weight: finalWeight,
                            type: randomFish.type
                        });

                        if (!userState.biggestFish || finalWeight > userState.biggestFish.weight) {
                            userState.biggestFish = { name: randomFish.name, weight: finalWeight, type: randomFish.type };
                        }
                        if (randomFish.type === 'rare') {
                            userState.totalRareCaught = (userState.totalRareCaught || 0) + 1;
                        }
                    }

                    userState.deployedTraps.splice(i, 1);
                    harvestedCount++;
                }
            }

            if (harvestedCount === 0) return api.sendMessage("Chưa có bẫy nào hoàn thành! Hãy đợi đủ 30 phút nhé.", threadID, messageID);

            saveData(data);
            return api.sendMessage(`🎉 Bạn đã thu hoạch được ${harvestedCount} bẫy!\nThu về tổng cộng ${totalFishCaught} con cá. Các bẫy đã được làm sạch và cất lại vào túi đồ. Hãy mở túi đồ (menu 2) để xem.`, threadID, messageID);
        }

        if (command === 'shop') {
            const itemsPerPage = 15;
            const totalPages = Math.ceil(rods.length / itemsPerPage) || 1;
            let page = parseInt(args[1]) || 1;
            if (page < 1) page = 1;
            if (page > totalPages) page = totalPages;

            const startIndex = (page - 1) * itemsPerPage;
            const pageItems = rods.slice(startIndex, startIndex + itemsPerPage);

            let msg = `🎣 ─── [ SHOP CẦN CÂU ] ─── 🎣\n`;
            msg += `📄 Trang [${page}/${totalPages}] • Tổng ${rods.length} cần câu\n━━━━━━━━━━━━━━━━━━━━\n`;

            pageItems.forEach(r => {
                const icon = rodIcons[r.id] || '🎣';
                const isOwned = userState.ownedRods && userState.ownedRods[r.id];
                const isEquipped = userState.rod && String(userState.rod.id) === r.id;
                let statusTag = '';
                if (isEquipped) statusTag = ' ⭐ [ĐANG DÙNG]';
                else if (isOwned) statusTag = ' ✅ [ĐÃ CÓ]';

                msg += `[${r.id}] ${icon} ${r.name}${statusTag}\n`;
                msg += `   └ 💰 ${r.price.toLocaleString('vi-VN')}$ • ⚖️ ${r.maxTension.toLocaleString('vi-VN')}kg • 🛡️ ${r.maxDurability} • 🐟 +${r.bigFishRate}%\n`;
            });

            msg += `━━━━━━━━━━━━━━━━━━━━\n`;
            msg += `👉 Reply ID cần để mua (vd: ${pageItems[0].id})\n`;
            msg += `💡 Dùng 'cauca choncan' để chuyển đổi các cần câu bạn đã có\n`;
            if (totalPages > 1) {
                msg += `👉 Reply 'next' (hoặc 'n') / 'prev' (hoặc 'p') để chuyển trang\n`;
                msg += `👉 Hoặc reply 'page <số>' để chuyển nhanh`;
            }

            return api.sendMessage(msg, threadID, (error, info) => {
                if (error || !info) return;
                global.client.handleReply.push({
                    type: "cauca_shop",
                    name: module.exports.config.name,
                    author: senderID,
                    messageID: info.messageID,
                    page: page,
                    totalPages: totalPages
                });
            });
        }

        if (command === 'mua') {
            const rodId = args[1];
            const rodInfo = rods.find(r => r.id === rodId);
            if (!rodInfo) return api.sendMessage("❌ ID cần câu không hợp lệ.", threadID, messageID);

            if (userState.ownedRods && userState.ownedRods[rodInfo.id]) {
                return api.sendMessage(`⚠️ Bạn đã sở hữu ${rodInfo.name} (Cấp ${rodInfo.id}) rồi!\n👉 Dùng lệnh: "cauca choncan ${rodInfo.id}" hoặc vào Menu (chọn 13) để đổi sang cần này.`, threadID, messageID);
            }

            if (userMoney < rodInfo.price) return api.sendMessage(`❌ Bạn không đủ tiền, cần ${rodInfo.price.toLocaleString('vi-VN')}$`, threadID, messageID);

            await Currencies.decreaseMoney(senderID, rodInfo.price);

            // Đồng bộ cần hiện tại trước khi đổi sang cần mới
            if (userState.rod && userState.rod.id) {
                if (!userState.ownedRods) userState.ownedRods = {};
                userState.ownedRods[String(userState.rod.id)] = userState.rod;
            }

            if (!userState.ownedRods) userState.ownedRods = {};
            const newRod = { id: rodInfo.id, currentDurability: rodInfo.maxDurability, charms: [] };
            userState.ownedRods[rodInfo.id] = newRod;
            userState.rod = newRod;
            saveData(data);
            return api.sendMessage(`✅ Bạn đã mua thành công ${rodInfo.name} và tự động trang bị làm cần chính!\n👉 Gõ 'cauca choncan' bất cứ lúc nào để xem và chuyển đổi giữa các cần câu bạn đang có.`, threadID, messageID);
        }

        if (command === 'khu') {
            const itemsPerPage = 15;
            const totalPages = Math.ceil(zones.length / itemsPerPage) || 1;
            let page = parseInt(args[1]) || 1;
            if (page < 1) page = 1;
            if (page > totalPages) page = totalPages;

            const startIndex = (page - 1) * itemsPerPage;
            const pageItems = zones.slice(startIndex, startIndex + itemsPerPage);

            const zoneIcons = {
                '1': '🏞️', '2': '🌊', '3': '🏖️', '4': '🛸', '5': '🪸',
                '6': '🌋', '7': '🐊', '8': '🕳️', '9': '⛩️', '10': '☁️',
                '11': '🌊', '12': '❄️', '13': '🌀', '14': '🏛️', '15': '🔥',
                '16': '🌠', '17': '🌌', '18': '🪐', '19': '⚡', '20': '👑'
            };

            let msg = `🗺️ ─── [ KHU VỰC CÂU CÁ ] ─── 🗺️\n`;
            msg += `📄 Trang [${page}/${totalPages}] • Tổng ${zones.length} khu vực\n━━━━━━━━━━━━━━━━━━━━\n`;

            pageItems.forEach(z => {
                const icon = zoneIcons[z.id] || '🗺️';
                msg += `[${z.id}] ${icon} ${z.name}\n`;
                msg += `   └ 🎖️ Cấp ${z.minLevel} • 🌟 ${z.rareRate}% hiếm • ⚖️ x${z.fishWeightMultiplier.toLocaleString('vi-VN')} • 💥 x${z.breakChanceMod} đứt\n`;
            });

            msg += `━━━━━━━━━━━━━━━━━━━━\n`;
            msg += `👉 Reply ID khu vực (1-${zones.length}) để di chuyển\n`;
            if (totalPages > 1) {
                msg += `👉 Reply 'next' (hoặc 'n') / 'prev' (hoặc 'p') để chuyển trang\n`;
                msg += `👉 Hoặc reply 'page <số>' để chuyển nhanh`;
            }

            return api.sendMessage(msg, threadID, (error, info) => {
                if (error || !info) return;
                global.client.handleReply.push({
                    type: "cauca_khu",
                    name: module.exports.config.name,
                    author: senderID,
                    messageID: info.messageID,
                    page: page,
                    totalPages: totalPages
                });
            });
        }

        if (command === 'chon') {
            const zoneId = args[1];
            const zoneInfo = zones.find(z => z.id === zoneId);
            if (!zoneInfo) return api.sendMessage("Khu vực không hợp lệ.", threadID, messageID);
            if ((userState.level || 1) < zoneInfo.minLevel) {
                return api.sendMessage(`⚠️ Khu vực này yêu cầu Cấp độ ${zoneInfo.minLevel} mới có thể di chuyển tới! Cấp hiện tại của bạn: ${userState.level || 1}.`, threadID, messageID);
            }

            userState.zone = zoneInfo.id;
            saveData(data);
            return api.sendMessage(`✅ Bạn đã di chuyển đến ${zoneInfo.name}!`, threadID, messageID);
        }

        if (command === 'tui') {
            let level = userState.level || 1;
            let exp = userState.exp || 0;
            let nextLevelExp = level * 100;
            const ownedCount = userState.ownedRods ? Object.keys(userState.ownedRods).length : (userState.rod ? 1 : 0);
            const curRod = userState.rod ? getRodInfo(userState.rod.id) : null;
            let rodMsg = curRod ? `Cần đang dùng: ${curRod.name} (${userState.rod.currentDurability}/${curRod.maxDurability}) [Sở hữu: ${ownedCount} cần]` : 'Chưa có cần câu';
            let zoneMsg = userState.zone ? `Đang ở: ${zones.find(z => z.id === userState.zone).name}` : 'Chưa chọn khu';
            let baitMsg = userState.activeBait ? `Mồi đang dùng: ${baitDb.find(b => b.id === userState.activeBait).name} (Còn ${userState.baits[userState.activeBait]})` : 'Đang câu chay';

            let msg = `🎒 == THÔNG TIN NGƯỜI CÂU & TÚI ĐỒ == 🎒\n🌟 Cấp độ: ${level} (EXP: ${exp}/${nextLevelExp})\n${rodMsg}\n${zoneMsg}\n${baitMsg}\n\n`;
            let totalWeight = 0;
            let totalValue = 0;

            userState.inventory.forEach(f => {
                totalWeight += f.weight;
                totalValue += f.weight * (f.type === 'rare' ? 600 : 150);
            });

            const ownedMatKeys = Object.keys(userState.materials || {}).filter(k => userState.materials[k] > 0);
            const totalMatCount = ownedMatKeys.reduce((s, k) => s + userState.materials[k], 0);

            msg += `🐟 Số cá: ${userState.inventory.length} con\n⚖️ Tổng KL: ${totalWeight.toFixed(2)} kg\n💰 Tổng giá trị dự kiến: ${totalValue.toFixed(0)}$\n`;
            msg += `🪵 Nguyên liệu chế tạo: ${ownedMatKeys.length} loại (${totalMatCount} cái) [Gõ 'cauca vp' để xem]\n\n`;
            msg += `👉 Reply "xem" để xem chi tiết các con cá đang có trong túi đồ.\n`;
            msg += `👉 Reply "vp" để mở túi xem các nguyên liệu chế tạo cần.`;

            return api.sendMessage(msg, threadID, (error, info) => {
                if (error || !info) return;
                global.client.handleReply.push({
                    type: "cauca_tui",
                    name: module.exports.config.name,
                    author: senderID,
                    messageID: info.messageID
                });
            }, messageID);
        }

        if (command === 'ban') {
            if (userState.inventory.length === 0) return api.sendMessage("Bạn không có con cá nào để bán!", threadID, messageID);

            const itemsPerPage = 15;
            let page = parseInt(args[1]) || 1;
            const totalPages = Math.ceil(userState.inventory.length / itemsPerPage) || 1;

            if (page < 1) page = 1;
            if (page > totalPages) page = totalPages;

            const startIndex = (page - 1) * itemsPerPage;
            const endIndex = Math.min(startIndex + itemsPerPage, userState.inventory.length);

            let listMsg = `🐟 == DANH SÁCH CÁ ĐỂ BÁN (Trang ${page}/${totalPages}) == 🐟\n\n`;
            for (let i = startIndex; i < endIndex; i++) {
                const f = userState.inventory[i];
                let price = f.weight * (f.type === 'rare' ? 600 : 150);
                listMsg += `${i + 1}. ${f.name} (Nặng: ${f.weight.toFixed(2)}kg | ${f.type === 'rare' ? 'Hiếm 🌟' : 'Thường'}) - Giá: ${Math.floor(price)}$\n`;
            }

            listMsg += `\nTrang hiện tại: ${page}/${totalPages} (${userState.inventory.length} con cá)\n`;
            listMsg += `👉 Hãy reply tin nhắn này với:\n`;
            listMsg += `- Số thứ tự cá muốn bán (VD: 1 3 5)\n`;
            listMsg += `- 'all' để bán tất cả\n`;
            if (page < totalPages) listMsg += `- 'next' hoặc 'n' để qua trang tiếp theo\n`;
            if (page > 1) listMsg += `- 'prev' hoặc 'p' để quay lại trang trước\n`;
            if (totalPages > 1) listMsg += `- 'trang <số>' để chuyển nhanh (VD: trang 2)`;

            return api.sendMessage(listMsg, threadID, (error, info) => {
                if (error || !info) return;
                global.client.handleReply.push({
                    type: "cauca_ban",
                    name: module.exports.config.name,
                    author: senderID,
                    messageID: info.messageID,
                    page: page
                });
            });
        }

        if (command === 'ban_process') {
            if (userState.inventory.length === 0) return api.sendMessage("Bạn không có con cá nào để bán!", threadID, messageID);

            let sellIndices = [];
            if (args[1] && args[1].toLowerCase() === 'all') {
                sellIndices = userState.inventory.map((_, idx) => idx);
            } else {
                for (let i = 1; i < args.length; i++) {
                    let idx = parseInt(args[i]) - 1;
                    if (!isNaN(idx) && idx >= 0 && idx < userState.inventory.length && !sellIndices.includes(idx)) {
                        sellIndices.push(idx);
                    }
                }
            }

            if (sellIndices.length === 0) return api.sendMessage("Lựa chọn không hợp lệ! Vui lòng nhập đúng số thứ tự của cá hoặc 'all'.", threadID, messageID);

            sellIndices.sort((a, b) => b - a);

            let totalValue = 0;
            let numFish = 0;

            for (let idx of sellIndices) {
                let f = userState.inventory[idx];
                totalValue += f.weight * (f.type === 'rare' ? 600 : 150);
                userState.inventory.splice(idx, 1);
                numFish++;
            }

            await Currencies.increaseMoney(senderID, Math.floor(totalValue));
            saveData(data);

            return api.sendMessage(`💰 Bạn đã bán ${numFish} con cá và thu về ${Math.floor(totalValue)}$!`, threadID, messageID);
        }

        if (command === 'sua') {
            if (!userState.rod && (!userState.ownedRods || Object.keys(userState.ownedRods).length === 0)) {
                return api.sendMessage("Bạn chưa có cần câu để sửa!", threadID, messageID);
            }

            const targetArg = args[1] ? String(args[1]).toLowerCase().trim() : '';

            // Sửa tất cả các cần câu bị hư hỏng: cauca sua all
            if (targetArg === 'all') {
                const ownedIds = Object.keys(userState.ownedRods || {});
                let totalCost = 0;
                let repairedRods = [];

                for (const rId of ownedIds) {
                    const rData = userState.ownedRods[rId];
                    const rInfo = getRodInfo(rId);
                    if (!rInfo || !rData) continue;
                    const lostDura = rInfo.maxDurability - (rData.currentDurability || 0);
                    if (lostDura > 0) {
                        const basePrice = rInfo.price || rInfo.cost || 50000000;
                        let c = Math.floor((lostDura / rInfo.maxDurability) * (basePrice * 0.15));
                        if (c < 1) c = 1;
                        totalCost += c;
                        repairedRods.push({ rId, rInfo, lostDura });
                    }
                }

                if (repairedRods.length === 0) {
                    return api.sendMessage("✨ Tất cả cần câu bạn đang sở hữu đều còn nguyên vẹn 100%, không cần sửa chữa!", threadID, messageID);
                }

                if (userMoney < totalCost) {
                    return api.sendMessage(`❌ Bạn không đủ tiền sửa tất cả cần! Tổng chi phí: ${totalCost.toLocaleString('vi-VN')}$, số dư của bạn: ${userMoney.toLocaleString('vi-VN')}$.`, threadID, messageID);
                }

                await Currencies.decreaseMoney(senderID, totalCost);
                for (const item of repairedRods) {
                    userState.ownedRods[item.rId].currentDurability = item.rInfo.maxDurability;
                    if (userState.rod && String(userState.rod.id) === item.rId) {
                        userState.rod.currentDurability = item.rInfo.maxDurability;
                    }
                }
                saveData(data);
                return api.sendMessage(`✅ Bạn đã sửa thành công tất cả ${repairedRods.length} chiếc cần câu với tổng chi phí ${totalCost.toLocaleString('vi-VN')}$!`, threadID, messageID);
            }

            // Sửa 1 cần câu cụ thể hoặc cần đang trang bị
            let targetRodObj = userState.rod;
            let targetRodInfo = getRodInfo(targetRodObj ? targetRodObj.id : null);

            if (targetArg && targetArg !== 'all') {
                if (!userState.ownedRods || !userState.ownedRods[targetArg]) {
                    return api.sendMessage(`❌ Bạn không sở hữu cần câu mang ID [${targetArg}]!`, threadID, messageID);
                }
                targetRodObj = userState.ownedRods[targetArg];
                targetRodInfo = getRodInfo(targetArg);
            }

            if (!targetRodObj || !targetRodInfo) {
                return api.sendMessage("❌ Dữ liệu cần câu cần sửa không hợp lệ!", threadID, messageID);
            }

            const lostDura = targetRodInfo.maxDurability - (targetRodObj.currentDurability || 0);
            if (lostDura <= 0) return api.sendMessage(`✨ Cần câu ${targetRodInfo.name} của bạn vẫn còn mới tinh 100%!`, threadID, messageID);

            const basePrice = targetRodInfo.price || targetRodInfo.cost || 50000000;
            let repairCost = Math.floor((lostDura / targetRodInfo.maxDurability) * (basePrice * 0.15));
            if (repairCost < 1) repairCost = 1;

            if (userMoney < repairCost) return api.sendMessage(`Bạn cần ${repairCost.toLocaleString('vi-VN')}$ để sửa cần ${targetRodInfo.name}, nhưng bạn chỉ có ${userMoney.toLocaleString('vi-VN')}$`, threadID, messageID);

            await Currencies.decreaseMoney(senderID, repairCost);
            targetRodObj.currentDurability = targetRodInfo.maxDurability;
            if (userState.ownedRods && userState.ownedRods[targetRodInfo.id]) {
                userState.ownedRods[targetRodInfo.id].currentDurability = targetRodInfo.maxDurability;
            }
            if (userState.rod && String(userState.rod.id) === String(targetRodInfo.id)) {
                userState.rod.currentDurability = targetRodInfo.maxDurability;
            }
            saveData(data);
            return api.sendMessage(`✅ Bạn đã sửa ${targetRodInfo.name} thành công với giá ${repairCost.toLocaleString('vi-VN')}$! (Độ bền hồi phục: ${targetRodInfo.maxDurability}/${targetRodInfo.maxDurability})`, threadID, messageID);
        }

        // ========================================================
        // CHỨC NĂNG 14: TRỘM CÁ
        // ========================================================
        if (command === 'trom') {
            const cooldownMs = 30000; // 30 giây giãn cách
            if (userState.lastStealTime && Date.now() - userState.lastStealTime < cooldownMs) {
                const remainingMs = cooldownMs - (Date.now() - userState.lastStealTime);
                const minutes = Math.floor(remainingMs / 60000);
                const seconds = Math.floor((remainingMs % 60000) / 1000);
                return api.sendMessage(`⚠️ Bạn vừa đi trộm gần đây! Vui lòng nghỉ ngơi và quay lại sau: ${minutes} phút ${seconds} giây.`, threadID, messageID);
            }

            let victimID = null;
            if (event.type === "message_reply") {
                victimID = event.messageReply.senderID;
            }

            if (victimID) {
                if (victimID === senderID) {
                    return api.sendMessage("❌ Bạn không thể tự trộm cá của chính mình!", threadID, messageID);
                }
                // Nếu reply nhầm tin nhắn của Bot (ví dụ từ menu) thì chuyển sang trộm ngẫu nhiên
                if (String(victimID) === String(api.getCurrentUserID())) {
                    victimID = null;
                }
            }

            if (!victimID) {
                // Trộm ngẫu nhiên
                const botID = String(api.getCurrentUserID());
                const allIDs = Object.keys(data).filter(id => id !== 'globalState' && !isNaN(id) && id !== senderID && id !== botID);
                if (allIDs.length === 0) {
                    return api.sendMessage("❌ Hiện tại chưa có người chơi nào khác tham gia game câu cá để trộm!", threadID, messageID);
                }
                victimID = allIDs[Math.floor(Math.random() * allIDs.length)];
            }

            const victimState = data[victimID];
            let victimName = "Người chơi khác";
            try {
                victimName = (global.data && global.data.userName && global.data.userName.get(victimID)) || await Users.getNameUser(victimID) || "Người chơi khác";
            } catch (e) { }

            if (!victimState || !victimState.inventory || victimState.inventory.length === 0) {
                return api.sendMessage(`❌ Trộm thất bại! Túi đồ của @${victimName} hiện đang trống rỗng, không có con cá nào!`, threadID, messageID);
            }

            // Bắt đầu tính thời gian cooldown của lượt trộm này
            userState.lastStealTime = Date.now();

            let isAdmin = false;
            try {
                const adminBot = [...new Set((global.config.ADMINBOT || []).concat(global.config.NDH || []).concat(global.config.ADMIN || []).map(String))];
                isAdmin = adminBot.includes(String(senderID));
            } catch (e) { }

            if (isAdmin) {
                // Admin có 90% thành công, 10% thất bại
                if (Math.random() * 100 >= 90) {
                    return api.sendMessage(`🚨 BÁO ĐỘNG!\nBạn là Admin đi trộm nhưng lại trượt chân ngã xuống ao nhà @${victimName} nên đành bỏ chạy, trộm thất bại!`, threadID, messageID);
                }
            } else if (victimState.pet) {
                // Người thường thì kiểm tra Pet chống trộm của nạn nhân
                const petInfo = pets.find(p => p.id === victimState.pet.id) || victimState.pet;
                const catchChance = petInfo.rate;
                if (Math.random() * 100 < catchChance) {
                    // Thief is caught by the victim's pet!
                    const thiefMoney = (await Currencies.getData(senderID)).money || 0;
                    // Phạt từ 10.000$ đến 50.000$
                    const fine = Math.min(thiefMoney, Math.floor(Math.random() * 40001) + 10000);
                    if (fine > 0) {
                        await Currencies.decreaseMoney(senderID, fine);
                        await Currencies.increaseMoney(victimID, fine);
                    }
                    return api.sendMessage(`🚨 BỊ BẮT QUẢ TANG!\nThú cưng bảo vệ vườn ${petInfo.name} của @${victimName} đã tóm gọn bạn đang trộm cá!\n💸 Bạn đã bị phạt ${fine.toLocaleString('vi-VN')}$ để đền bù cho nạn nhân!`, threadID, messageID);
                }
            }

            // Trộm thành công ngẫu nhiên từ 1 con đến HẾT CẢ KHO của nạn nhân (phân phối lệch ưu tiên số lượng ít cá)
            const totalFish = victimState.inventory.length;
            const factor = Math.pow(Math.random(), 2.5); // Mũi lệch về số nhỏ
            const stealCount = Math.min(totalFish, Math.floor(factor * totalFish) + 1);

            let stolenList = [];
            for (let i = 0; i < stealCount; i++) {
                const fishIndex = Math.floor(Math.random() * victimState.inventory.length);
                const stolenFish = victimState.inventory.splice(fishIndex, 1)[0];
                if (!userState.inventory) userState.inventory = [];
                userState.inventory.push(stolenFish);
                stolenList.push(stolenFish);
            }

            saveData(data);

            let successMsg = `🎉 TRỘM CÁ THÀNH CÔNG!\nBạn đã lẻn vào túi đồ của @${victimName} và trộm thành công ${stealCount}/${totalFish} con cá:\n`;
            stolenList.forEach((fish, idx) => {
                successMsg += `🐟 ${idx + 1}. ${fish.name} (Nặng: ${fish.weight}kg | ${fish.type === 'rare' ? 'Hiếm 🌟' : 'Thường'})\n`;
            });
            return api.sendMessage(successMsg, threadID, messageID);
        }

        // ========================================================
        // CHỨC NĂNG 15: SHOP PET CHỐNG TRỘM
        // ========================================================
        if (command === 'pet') {
            const type = args[1] ? args[1].toLowerCase() : '';

            if (type === 'buy') {
                const index = parseInt(args[2]) - 1;
                const selectedPet = pets[index];
                if (!selectedPet) {
                    return api.sendMessage("❌ Lựa chọn pet không hợp lệ! Vui lòng nhập đúng số thứ tự của Pet (1-10).", threadID, messageID);
                }

                if (userMoney < selectedPet.price) {
                    return api.sendMessage(`❌ Bạn không đủ tiền để mua pet này! Cần ${selectedPet.price.toLocaleString('vi-VN')}$, số dư của bạn: ${userMoney.toLocaleString('vi-VN')}$.`, threadID, messageID);
                }

                await Currencies.decreaseMoney(senderID, selectedPet.price);
                userState.pet = {
                    id: selectedPet.id,
                    name: selectedPet.name,
                    rate: selectedPet.rate
                };
                saveData(data);

                return api.sendMessage(`🎉 CHÚC MỪNG! Bạn đã sở hữu thú cưng ${selectedPet.name} thành công!\n🛡️ Pet này sẽ bảo vệ túi cá của bạn vĩnh viễn khỏi bọn trộm với tỷ lệ bắt giữ thành công là ${selectedPet.rate}%.`, threadID, messageID);
            }

            // Show Pet Shop
            const itemsPerPage = 15;
            const totalPages = Math.ceil(pets.length / itemsPerPage) || 1;
            let page = parseInt(args[1]) || 1;
            if (page < 1) page = 1;
            if (page > totalPages) page = totalPages;

            const startIndex = (page - 1) * itemsPerPage;
            const pageItems = pets.slice(startIndex, startIndex + itemsPerPage);

            let petMsg = `🐶 ─── [ SHOP THÚ CƯNG BẢO VỆ ] ─── 🐶\n`;
            petMsg += `📄 Trang [${page}/${totalPages}] • Chống trộm cá vĩnh viễn\n`;
            if (userState.pet) {
                petMsg += `🐾 Thú cưng hiện tại: ${userState.pet.name} (Chống trộm: ${userState.pet.rate}%)\n`;
            } else {
                petMsg += `🐾 Thú cưng hiện tại: Chưa có\n`;
            }
            petMsg += `━━━━━━━━━━━━━━━━━━━━\n`;

            pageItems.forEach((p, idx) => {
                const actualIndex = startIndex + idx + 1;
                petMsg += `[${actualIndex}] ${p.name}\n`;
                petMsg += `   └ 💰 ${p.price.toLocaleString('vi-VN')}$ • 🛡️ Chống trộm: ${p.rate}%\n`;
            });

            petMsg += `━━━━━━━━━━━━━━━━━━━━\n`;
            petMsg += `👉 Reply số thứ tự (1-${pets.length}) để mua Pet\n`;
            if (totalPages > 1) {
                petMsg += `👉 Reply 'next' (hoặc 'n') / 'prev' (hoặc 'p') để chuyển trang\n`;
                petMsg += `👉 Hoặc reply 'page <số>' để chuyển nhanh\n`;
            }
            petMsg += `👉 Reply 'quaylai' để trở về menu chính`;

            return api.sendMessage(petMsg, threadID, (error, info) => {
                if (error || !info) return;
                global.client.handleReply.push({
                    type: "cauca_pet_shop",
                    name: module.exports.config.name,
                    author: senderID,
                    messageID: info.messageID,
                    page: page,
                    totalPages: totalPages
                });
            });
        }

        // ========================================================
        // CHỨC NĂNG 16: MUA EXP BẰNG TIỀN
        // ========================================================
        if (command === 'muaexp') {
            const expAmount = parseInt(args[1]);
            if (isNaN(expAmount) || expAmount <= 0) {
                return api.sendMessage("❌ Vui lòng nhập số lượng EXP muốn mua! Ví dụ: '-cauca muaexp 100'", threadID, messageID);
            }

            const cost = expAmount * 500; // 500$ = 1 EXP (giá cao)
            if (userMoney < cost) {
                return api.sendMessage(`❌ Bạn không đủ tiền! Mua ${expAmount} EXP cần ${cost.toLocaleString('vi-VN')}$, tài khoản hiện tại: ${userMoney.toLocaleString('vi-VN')}$.`, threadID, messageID);
            }

            await Currencies.decreaseMoney(senderID, cost);
            const levelUp = gainExp(userState, expAmount);
            saveData(data);

            let levelUpMsg = "";
            if (levelUp) {
                levelUpMsg = `\n\n🎉 CHÚC MỪNG! Bạn đã tăng lên Cấp độ ${userState.level}! Hãy dùng lệnh chọn khu vực để xem những nơi câu mới đã mở khóa!`;
            }

            return api.sendMessage(`🧪 MUA EXP THÀNH CÔNG!\nBạn đã dùng ${cost.toLocaleString('vi-VN')}$ để mua thành công +${expAmount} EXP!${levelUpMsg}`, threadID, messageID);
        }

        // ========================================================
        // CHỨC NĂNG 17: XEM CHI TIẾT CẦN CÂU & CHARM ĐÃ GẮN
        // ========================================================
        if (command === 'xemcan' || command === 'can' || command === 'rod') {
            if (!userState.rod) {
                return api.sendMessage("⚠️ Bạn chưa sở hữu cần câu nào!\nHãy vào Cửa Hàng Tổng Hợp ('cauca shop_main' -> chọn 1) để sắm cho mình một chiếc cần nhé.", threadID, messageID);
            }

            const rodInfo = getRodInfo(userState.rod.id);
            if (!rodInfo) {
                return api.sendMessage("❌ Dữ liệu cần câu của bạn bị lỗi hoặc không tồn tại trong hệ thống!", threadID, messageID);
            }

            const currentDura = userState.rod.currentDurability;
            const maxDura = rodInfo.maxDurability;
            const duraPercent = Math.max(0, Math.min(100, Math.round((currentDura / maxDura) * 100)));

            // Thanh độ bền trực quan (10 khối)
            const filledBlocks = Math.round(duraPercent / 10);
            const emptyBlocks = 10 - filledBlocks;
            const healthBar = "🟩".repeat(filledBlocks) + "⬛".repeat(emptyBlocks);

            let statusText = "Mới tinh ✨";
            if (duraPercent === 0) statusText = "ĐÃ HỎNG ❌ (Cần sửa để câu tiếp)";
            else if (duraPercent < 20) statusText = "Sắp gãy ⚠️ (Cần sửa gấp)";
            else if (duraPercent < 50) statusText = "Hơi mòn 🟡";
            else if (duraPercent < 90) statusText = "Tốt 🟢";

            // Thống kê Charm đã gắn
            const attachedCharms = userState.rod.charms || [];
            let totalBonusBigFish = 0;
            let totalBonusBreakReduce = 0;

            const maxSlots = rodInfo.maxCharmSlots || 5;
            let charmListText = "";
            if (attachedCharms.length === 0) {
                charmListText = `• Chưa gắn Charm nào (Trống 0/${maxSlots} khe)\n💡 Gợi ý: Dùng lệnh 'cauca charm' để gắn Charm gia tăng sức mạnh!`;
            } else {
                attachedCharms.forEach((cId, idx) => {
                    const cData = charmDb.find(c => c.id === cId);
                    if (cData) {
                        totalBonusBigFish += cData.bonusBigFish;
                        totalBonusBreakReduce += cData.bonusBreakReduce;
                        charmListText += `${idx + 1}. ${cData.name}\n   • Tăng cá to: +${cData.bonusBigFish}% | Giảm đứt dây: -${cData.bonusBreakReduce}%\n`;
                    } else {
                        charmListText += `${idx + 1}. Charm không xác định (${cId})\n`;
                    }
                });
            }

            // Mồi câu đang dùng (nếu có)
            let baitText = "Đang câu chay (Không dùng mồi)";
            let baitBigFishBonus = 0;
            if (userState.activeBait) {
                const bData = baitDb.find(b => b.id === userState.activeBait);
                if (bData) {
                    baitBigFishBonus = bData.bonusBigFish;
                    const remain = userState.baits[bData.id] || 0;
                    baitText = `${bData.name} (Còn ${remain} mồi | +${bData.bonusBigFish}% cá to)`;
                }
            }

            const totalFinalBigFish = rodInfo.bigFishRate + totalBonusBigFish + baitBigFishBonus;

            let msg = `🎣 == THÔNG TIN CẦN CÂU CỦA BẠN == 🎣\n━━━━━━━━━━━━━━━━━━━━\n`;
            msg += `🏷️ Tên cần: ${rodInfo.name} (Cấp ${rodInfo.id})\n`;
            if (rodInfo.cost) {
                msg += `💰 Phí chế tạo: ${rodInfo.cost.toLocaleString('vi-VN')}$ [Cần Ẩn Chế Tạo]\n`;
            } else {
                msg += `💰 Giá trị mua: ${(rodInfo.price || 0).toLocaleString('vi-VN')}$\n`;
            }
            msg += `🛡️ Độ bền: ${currentDura}/${maxDura} [${duraPercent}%] (${statusText})\n`;
            msg += `   ${healthBar}\n`;
            msg += `⚖️ Sức chịu tải tối đa: ${rodInfo.maxTension.toLocaleString('vi-VN')} kg\n`;
            msg += `📈 Tỷ lệ cá to gốc: +${rodInfo.bigFishRate}%\n\n`;

            msg += `✨ CHARM ĐÃ GẮN (${attachedCharms.length}/${maxSlots} khe):\n`;
            msg += `${charmListText}\n`;
            msg += `━━━━━━━━━━━━━━━━━━━━\n`;
            if (rodInfo.perkDesc) {
                msg += `🌟 HIỆU ỨNG NỘI TẠI ĐỘC QUYỀN:\n${rodInfo.perkDesc}\n━━━━━━━━━━━━━━━━━━━━\n`;
            }
            msg += `📊 TỔNG CHỈ SỐ BUFF CỦA CẦN:\n`;
            msg += `🎯 Tổng tỷ lệ bắt cá to: +${totalFinalBigFish}% (+${rodInfo.bigFishRate}% cần + ${totalBonusBigFish}% Charm${baitBigFishBonus > 0 ? ` + ${baitBigFishBonus}% Mồi` : ''})\n`;
            msg += `🛡️ Khả năng chống đứt dây: -${totalBonusBreakReduce}% nguy cơ đứt dây\n`;
            msg += `🐛 Mồi đang sử dụng: ${baitText}\n`;
            msg += `━━━━━━━━━━━━━━━━━━━━\n`;
            msg += `💡 Các thao tác nhanh:\n`;
            msg += `• cauca choncan : Chọn / Đổi cần câu đang có tùy ý\n`;
            msg += `• cauca charm : Gắn hoặc tháo Charm cho cần\n`;
            msg += `• cauca ganmoi : Gắn hoặc tháo mồi câu\n`;
            msg += `• cauca sua : Sửa cần câu khi bị hao mòn (hoặc 'cauca sua all')`;

            return api.sendMessage(msg, threadID, messageID);
        }

        // ========================================================
        // CHỨC NĂNG 18: CHỌN / ĐỔI CẦN CÂU ĐANG SỞ HỮU (TÙY Ý)
        // ========================================================
        if (command === 'choncan' || command === 'doican' || command === 'usecan' || command === 'cancon') {
            if (!userState.ownedRods) userState.ownedRods = {};
            // Tự động đồng bộ cần hiện tại vào danh sách sở hữu nếu có
            if (userState.rod && userState.rod.id) {
                if (!userState.ownedRods[String(userState.rod.id)]) {
                    userState.ownedRods[String(userState.rod.id)] = userState.rod;
                }
            }

            const ownedIds = Object.keys(userState.ownedRods).filter(id => getAllRods().some(r => r.id === id));
            if (ownedIds.length === 0) {
                return api.sendMessage("⚠️ Bạn chưa sở hữu chiếc cần câu nào!\n👉 Hãy vào Cửa hàng Cần câu ('cauca shop') hoặc Chế tạo Cần Ẩn ('cauca chetao') nhé.", threadID, messageID);
            }

            // Sắp xếp các cần câu (Cần thường 1-19, sau đó đến Cần ẩn s1-s25)
            ownedIds.sort((a, b) => {
                const isSecretA = String(a).startsWith('s');
                const isSecretB = String(b).startsWith('s');
                if (isSecretA && !isSecretB) return 1;
                if (!isSecretA && isSecretB) return -1;
                const numA = parseInt(String(a).replace(/\D/g, '')) || 0;
                const numB = parseInt(String(b).replace(/\D/g, '')) || 0;
                return numA - numB;
            });

            // Nếu người dùng nhập ID để trang bị (ví dụ: cauca choncan 10)
            let targetArg = args[1] ? String(args[1]).trim() : '';

            // Xử lý chuyển trang nếu là 'page' hoặc 'trang'
            let isPageReq = false;
            let targetPage = 1;
            if (targetArg.toLowerCase() === 'page' || targetArg.toLowerCase() === 'trang') {
                isPageReq = true;
                targetPage = parseInt(args[2]) || 1;
            }

            if (targetArg && !isPageReq) {
                const targetRodInfo = getAllRods().find(r => r.id === targetArg);
                if (!targetRodInfo) {
                    return api.sendMessage(`❌ Cần câu mang ID [${targetArg}] không tồn tại trong hệ thống!`, threadID, messageID);
                }

                if (!userState.ownedRods[targetArg]) {
                    return api.sendMessage(`⚠️ Bạn chưa sở hữu ${targetRodInfo.name} (ID: ${targetArg})!\n👉 Gõ 'cauca choncan' để xem danh sách cần bạn đang có, hoặc 'cauca shop' để mua thêm.`, threadID, messageID);
                }

                if (userState.rod && String(userState.rod.id) === targetArg) {
                    return api.sendMessage(`⚠️ Bạn đang trang bị và sử dụng ${targetRodInfo.name} (Cấp ${targetArg}) rồi!`, threadID, messageID);
                }

                // Lưu lại trạng thái cần câu hiện tại
                if (userState.rod && userState.rod.id) {
                    userState.ownedRods[String(userState.rod.id)] = {
                        id: String(userState.rod.id),
                        currentDurability: userState.rod.currentDurability,
                        charms: Array.isArray(userState.rod.charms) ? [...userState.rod.charms] : []
                    };
                }

                // Trang bị cần câu mới được chọn
                const chosenRod = userState.ownedRods[targetArg];
                userState.rod = {
                    id: String(chosenRod.id),
                    currentDurability: typeof chosenRod.currentDurability === 'number' ? chosenRod.currentDurability : targetRodInfo.maxDurability,
                    charms: Array.isArray(chosenRod.charms) ? [...chosenRod.charms] : []
                };
                userState.ownedRods[targetArg] = userState.rod;
                saveData(data);

                const icon = rodIcons[targetArg] || '🎣';
                let charmNames = "Chưa gắn";
                if (userState.rod.charms && userState.rod.charms.length > 0) {
                    charmNames = userState.rod.charms.map(cId => {
                        const c = charmDb.find(item => item.id === cId);
                        return c ? c.name : cId;
                    }).join(", ");
                }

                let switchMsg = `🎉 ĐỔI CẦN CÂU THÀNH CÔNG!\n━━━━━━━━━━━━━━━━━━━━\n`;
                switchMsg += `🎣 Cần đang trang bị: ${icon} ${targetRodInfo.name} (Cấp ${targetRodInfo.id})\n`;
                switchMsg += `🛡️ Độ bền: ${userState.rod.currentDurability}/${targetRodInfo.maxDurability}\n`;
                switchMsg += `⚖️ Sức chịu tải: ${targetRodInfo.maxTension.toLocaleString('vi-VN')} kg\n`;
                switchMsg += `📈 Tỷ lệ cá to gốc: +${targetRodInfo.bigFishRate}%\n`;
                switchMsg += `✨ Charm đã gắn (${userState.rod.charms.length}/5): ${charmNames}\n`;
                switchMsg += `━━━━━━━━━━━━━━━━━━━━\n`;
                switchMsg += `👉 Chúc bạn câu được thật nhiều cá to quý hiếm! 🐟✨`;

                return api.sendMessage(switchMsg, threadID, messageID);
            }

            // Hiển thị danh sách cần câu đang sở hữu (hỗ trợ phân trang nếu > 15 cần)
            const itemsPerPage = 15;
            const totalPages = Math.ceil(ownedIds.length / itemsPerPage) || 1;
            let page = isPageReq ? targetPage : 1;
            if (page < 1) page = 1;
            if (page > totalPages) page = totalPages;

            const startIndex = (page - 1) * itemsPerPage;
            const pageItems = ownedIds.slice(startIndex, startIndex + itemsPerPage);

            let listMsg = `🎣 ─── [ CẦN CÂU BẠN SỞ HỮU ] ─── 🎣\n`;
            listMsg += `📄 Trang [${page}/${totalPages}] • Sở hữu ${ownedIds.length} chiếc cần\n━━━━━━━━━━━━━━━━━━━━\n`;

            pageItems.forEach(id => {
                const rInfo = getRodInfo(id);
                if (!rInfo) return;
                const oRod = userState.ownedRods[id];
                const isEquipped = userState.rod && String(userState.rod.id) === id;
                const icon = getRodIcon(id);
                const curDura = typeof oRod.currentDurability === 'number' ? oRod.currentDurability : rInfo.maxDurability;
                const duraPercent = Math.max(0, Math.min(100, Math.round((curDura / rInfo.maxDurability) * 100)));
                const charmCount = (oRod.charms || []).length;
                const maxSlots = rInfo.maxCharmSlots || 5;

                listMsg += `[${id}] ${icon} ${rInfo.name} ${isEquipped ? '⭐ [ĐANG DÙNG]' : '🔄 [SẴN SÀNG]'}\n`;
                listMsg += `   ├ 🛡️ Độ bền: ${curDura}/${rInfo.maxDurability} (${duraPercent}%)\n`;
                listMsg += `   ├ ⚖️ Tải: ${rInfo.maxTension.toLocaleString('vi-VN')}kg • 🐟 +${rInfo.bigFishRate}%\n`;
                if (rInfo.perkDesc) {
                    listMsg += `   ├ 🌟 Kỹ năng: ${rInfo.perkDesc}\n`;
                }
                if (charmCount > 0) {
                    const charmSummary = (oRod.charms || []).map(cId => {
                        const c = charmDb.find(item => item.id === cId);
                        return c ? c.name : cId;
                    }).join(", ");
                    listMsg += `   └ ✨ Charm (${charmCount}/${maxSlots}): ${charmSummary}\n`;
                } else {
                    listMsg += `   └ ✨ Charm: Chưa gắn (0/${maxSlots})\n`;
                }
            });

            listMsg += `━━━━━━━━━━━━━━━━━━━━\n`;
            listMsg += `👉 Reply ID cần câu (VD: ${pageItems[0]}) để đổi sang cần đó!\n`;
            listMsg += `💡 Hoặc gõ trực tiếp: cauca choncan <ID>\n`;
            if (totalPages > 1) {
                listMsg += `👉 Reply 'next' (hoặc 'n') / 'prev' (hoặc 'p') để chuyển trang\n`;
                listMsg += `👉 Hoặc reply 'page <số>' để chuyển nhanh`;
            }

            return api.sendMessage(listMsg, threadID, (error, info) => {
                if (error || !info) return;
                global.client.handleReply.push({
                    type: "cauca_choncan",
                    name: module.exports.config.name,
                    author: senderID,
                    messageID: info.messageID,
                    page: page,
                    totalPages: totalPages
                });
            }, messageID);
        }

        // ========================================================
        // ALIAS TIỆN LỢI CHO GHÉP CHARM: cauca ghep
        // ========================================================
        if (command === 'ghep' || command === 'ghepcharm') {
            return module.exports.run({ event, api, args: ['charm', 'ghep', ...args.slice(1)], Currencies, Users });
        }

        if (command === 'dangban' || command === 'bancharm') {
            return module.exports.run({ event, api, args: ['cho', 'ban', ...args.slice(1)], Currencies, Users });
        }

        // ========================================================
        // CHỨC NĂNG 19: CHỢ GIAO DỊCH CHARM P2P (MUA / BÁN GIỮA NGƯỜI CHƠI)
        // ========================================================
        if (command === 'cho' || command === 'market' || command === 'chocau' || command === 'chocauca') {
            if (!Array.isArray(data.globalState.market)) data.globalState.market = [];
            if (!data.globalState.nextMarketId) data.globalState.nextMarketId = 1;

            const sub = (args[1] || '').toLowerCase();

            // 1. ĐĂNG BÁN: cauca cho ban [ID_Charm] [Giá]
            if (sub === 'ban' || sub === 'sell' || sub === 'dang' || sub === 'ban_page') {
                const isPage = sub === 'ban_page' || (args[2] && (args[2].toLowerCase() === 'page' || args[2].toLowerCase() === 'trang'));
                let page = 1;
                if (sub === 'ban_page') page = parseInt(args[2]) || 1;
                else if (args[2] && (args[2].toLowerCase() === 'page' || args[2].toLowerCase() === 'trang')) page = parseInt(args[3]) || 1;

                // Nếu người dùng KHÔNG nhập charmId hoặc đang yêu cầu chuyển trang: HIỂN THỊ DANH SÁCH CHARM ĐỂ CHỌN BÁN
                if (!args[2] || isPage) {
                    if (!Array.isArray(userState.charms) || userState.charms.length === 0) {
                        return api.sendMessage("🎒 Túi đồ của bạn hiện đang trống rỗng, không có Charm nào để đăng bán!\n👉 Hãy mở Hộp Charm Bí Ẩn ('cauca gacha') hoặc ghé Chợ Charm ('cauca cho') nhé.", threadID, messageID);
                    }

                    let grouped = {};
                    userState.charms.forEach(cId => {
                        grouped[cId] = (grouped[cId] || 0) + 1;
                    });
                    const charmKeys = Object.keys(grouped);

                    if (charmKeys.length === 0) {
                        return api.sendMessage("🎒 Bạn không có Charm nào trong túi đồ để đăng bán!", threadID, messageID);
                    }

                    const itemsPerPage = 15;
                    const totalPages = Math.ceil(charmKeys.length / itemsPerPage) || 1;
                    if (page < 1) page = 1;
                    if (page > totalPages) page = totalPages;

                    const startIndex = (page - 1) * itemsPerPage;
                    const pageKeys = charmKeys.slice(startIndex, startIndex + itemsPerPage);

                    let listMsg = `🏷️ ═══ [ ĐĂNG BÁN CHARM LÊN CHỢ ] ═══ 🏷️\n`;
                    listMsg += `📄 Trang [${page}/${totalPages}] • Bạn đang có ${charmKeys.length} loại Charm trong túi\n━━━━━━━━━━━━━━━━━━━━\n`;

                    pageKeys.forEach(cId => {
                        const cData = charmDb.find(c => c.id === cId);
                        const name = cData ? cData.name : cId;
                        const count = grouped[cId];
                        const bonusBig = cData ? cData.bonusBigFish : 0;
                        const bonusBreak = cData ? cData.bonusBreakReduce : 0;
                        listMsg += `[ ${cId} ] ${name}\n`;
                        listMsg += `   └ Số lượng: ${count} cái • 🐟 +${bonusBig}% cá to • 🛡️ -${bonusBreak}% đứt dây\n`;
                    });

                    listMsg += `━━━━━━━━━━━━━━━━━━━━\n`;
                    listMsg += `👉 Hãy reply tin nhắn này với: <ID_Charm> <Giá_bán>\n`;
                    listMsg += `💡 Ví dụ: ${pageKeys[0]} 50000000 (Đăng bán ${pageKeys[0]} với giá 50.000.000$)\n`;
                    listMsg += `(Lưu ý: Giá bán tối thiểu 1.000$, tối đa 10 nghìn tỷ)\n`;
                    if (totalPages > 1) {
                        listMsg += `👉 Reply 'next' (hoặc 'n') / 'prev' (hoặc 'p') để chuyển trang\n`;
                        listMsg += `👉 Hoặc reply 'page <số>' để chuyển nhanh`;
                    }

                    return api.sendMessage(listMsg, threadID, (error, info) => {
                        if (error || !info) return;
                        global.client.handleReply.push({
                            type: "cauca_cho_dangban",
                            name: module.exports.config.name,
                            author: senderID,
                            messageID: info.messageID,
                            page: page,
                            totalPages: totalPages
                        });
                    }, messageID);
                }

                // Xử lý đăng bán khi có ID_Charm và Giá
                const targetCharmId = (args[2] || '').toLowerCase();
                const cData = charmDb.find(c => c.id === targetCharmId);
                if (!cData) return api.sendMessage(`❌ ID Charm [${targetCharmId}] không hợp lệ! Vui lòng chọn từ c1 đến c18.`, threadID, messageID);

                const price = parseInt(args[3]);
                if (isNaN(price) || price < 1000) {
                    return api.sendMessage("❌ Giá bán không hợp lệ! Giá niêm yết tối thiểu là 1.000$.\n👉 Ví dụ: cauca cho ban " + targetCharmId + " 50000000", threadID, messageID);
                }
                if (price > 10000000000000) {
                    return api.sendMessage("❌ Giá bán tối đa là 10.000.000.000.000$ (10 nghìn tỷ)!", threadID, messageID);
                }

                if (!Array.isArray(userState.charms) || userState.charms.length === 0) {
                    return api.sendMessage("🎒 Túi đồ của bạn hiện không có Charm nào để bán!", threadID, messageID);
                }

                const charmIndex = userState.charms.indexOf(targetCharmId);
                if (charmIndex === -1) {
                    return api.sendMessage(`❌ Bạn không có Charm ${cData.name} trong túi đồ! (Lưu ý: Nếu Charm đang gắn trên cần câu, bạn phải vào 'cauca charm' tháo ra trước).`, threadID, messageID);
                }

                const myActiveListings = data.globalState.market.filter(o => String(o.sellerID) === String(senderID));
                if (myActiveListings.length >= 20) {
                    return api.sendMessage("⚠️ Bạn đã đăng bán tối đa 20 Charm trên Chợ! Vui lòng đợi người khác mua hoặc hủy bớt tin rao cũ.", threadID, messageID);
                }

                userState.charms.splice(charmIndex, 1);

                const orderId = data.globalState.nextMarketId++;
                const sellerName = await fetchUserName(senderID);

                data.globalState.market.push({
                    id: orderId,
                    sellerID: String(senderID),
                    sellerName: sellerName,
                    charmId: targetCharmId,
                    price: price,
                    time: Date.now()
                });

                saveData(data);

                let postMsg = `🎉 ĐĂNG BÁN CHARM THÀNH CÔNG!\n━━━━━━━━━━━━━━━━━━━━\n`;
                postMsg += `✨ Vật phẩm: ${cData.name} [${cData.rarity}]\n`;
                postMsg += `📊 Chỉ số: +${cData.bonusBigFish}% cá to • -${cData.bonusBreakReduce}% đứt dây\n`;
                postMsg += `💰 Giá niêm yết: ${price.toLocaleString('vi-VN')}$\n`;
                postMsg += `🏷️ Mã tin rao: #${orderId}\n`;
                postMsg += `━━━━━━━━━━━━━━━━━━━━\n`;
                postMsg += `👉 Charm đã được đưa lên kệ Chợ ('cauca cho'). Khi có người mua, tiền sẽ tự động chuyển vào tài khoản của bạn!\n`;
                postMsg += `💡 Rút lại Charm về túi: gõ 'cauca cho huy ${orderId}'`;

                return api.sendMessage(postMsg, threadID, messageID);
            }

            // 2. MUA CHARM: cauca cho mua <Mã_Đơn>
            if (sub === 'mua' || sub === 'buy') {
                const rawId = String(args[2] || '').replace('#', '').replace('m', '').replace('M', '').trim();
                const targetId = parseInt(rawId);
                if (isNaN(targetId)) {
                    return api.sendMessage("❌ Vui lòng nhập đúng Mã tin rao cần mua! Ví dụ: cauca cho mua 1", threadID, messageID);
                }

                const orderIndex = data.globalState.market.findIndex(o => o.id === targetId);
                if (orderIndex === -1) {
                    return api.sendMessage(`❌ Tin rao mang mã #${targetId} không tồn tại hoặc đã được người khác mua mất rồi!`, threadID, messageID);
                }

                const order = data.globalState.market[orderIndex];

                if (String(order.sellerID) === String(senderID)) {
                    return api.sendMessage(`❌ Bạn không thể tự mua Charm do chính mình đăng bán! Nếu muốn rút lại Charm về túi đồ, hãy gõ: cauca cho huy ${order.id}`, threadID, messageID);
                }

                if (userMoney < order.price) {
                    return api.sendMessage(`❌ Bạn không đủ tiền để mua Charm này! Giá bán là ${order.price.toLocaleString('vi-VN')}$, nhưng bạn chỉ có ${userMoney.toLocaleString('vi-VN')}$.`, threadID, messageID);
                }

                // Thực hiện giao dịch
                await Currencies.decreaseMoney(senderID, order.price);
                await Currencies.increaseMoney(order.sellerID, order.price);

                if (!userState.charms) userState.charms = [];
                userState.charms.push(order.charmId);

                data.globalState.market.splice(orderIndex, 1);
                saveData(data);

                const cData = charmDb.find(c => c.id === order.charmId) || { name: order.charmId, bonusBigFish: 0, bonusBreakReduce: 0 };

                let buyMsg = `🎉 MUA CHARM THÀNH CÔNG!\n━━━━━━━━━━━━━━━━━━━━\n`;
                buyMsg += `✨ Vật phẩm: ${cData.name}\n`;
                buyMsg += `📊 Buff: +${cData.bonusBigFish}% cá to • -${cData.bonusBreakReduce}% đứt dây\n`;
                buyMsg += `💸 Số tiền thanh toán: ${order.price.toLocaleString('vi-VN')}$\n`;
                buyMsg += `🧑 Người bán: ${order.sellerName || ('UID ' + String(order.sellerID).slice(-4))}\n`;
                buyMsg += `━━━━━━━━━━━━━━━━━━━━\n`;
                buyMsg += `📦 Charm đã được chuyển an toàn vào túi đồ của bạn!\n👉 Vào 'cauca charm' để gắn Charm vào cần câu.`;

                return api.sendMessage(buyMsg, threadID, messageID);
            }

            // 3. HỦY TIN RAO: cauca cho huy <Mã_Đơn>
            if (sub === 'huy' || sub === 'cancel' || sub === 'xoa') {
                const rawId = String(args[2] || '').replace('#', '').replace('m', '').replace('M', '').trim();
                const targetId = parseInt(rawId);
                if (isNaN(targetId)) {
                    return api.sendMessage("❌ Vui lòng nhập đúng Mã tin rao cần hủy! Ví dụ: cauca cho huy 1", threadID, messageID);
                }

                const orderIndex = data.globalState.market.findIndex(o => o.id === targetId);
                if (orderIndex === -1) {
                    return api.sendMessage(`❌ Tin rao mang mã #${targetId} không tồn tại trên Chợ!`, threadID, messageID);
                }

                const order = data.globalState.market[orderIndex];
                const adminList = [...new Set((global.config.ADMINBOT || []).concat(global.config.NDH || []).concat(global.config.ADMIN || []).map(String))];
                const isAdmin = adminList.includes(String(senderID));

                if (String(order.sellerID) !== String(senderID) && !isAdmin) {
                    return api.sendMessage("❌ Bạn không phải là chủ sở hữu của tin rao này nên không thể hủy!", threadID, messageID);
                }

                if (!data[order.sellerID]) {
                    data[order.sellerID] = { inventory: [], rod: null, zone: null, charms: [], baits: {}, activeBait: null, ownedTraps: {}, deployedTraps: [], exp: 0, level: 1, ownedRods: {} };
                }
                if (!Array.isArray(data[order.sellerID].charms)) data[order.sellerID].charms = [];
                data[order.sellerID].charms.push(order.charmId);

                data.globalState.market.splice(orderIndex, 1);
                saveData(data);

                const cData = charmDb.find(c => c.id === order.charmId) || { name: order.charmId };
                return api.sendMessage(`✅ HỦY TIN RAO THÀNH CÔNG!\nBạn đã rút ${cData.name} khỏi kệ Chợ và hoàn trả lại vào túi đồ của bạn.`, threadID, messageID);
            }

            // 4. XEM CÁC ĐƠN CỦA TÔI: cauca cho my
            if (sub === 'my' || sub === 'cuatoi' || sub === 'me') {
                const myOrders = data.globalState.market.filter(o => String(o.sellerID) === String(senderID));
                if (myOrders.length === 0) {
                    return api.sendMessage("📦 Bạn hiện tại chưa đăng bán món Charm nào trên Chợ!\n👉 Hãy gõ: cauca cho ban <ID_Charm> <Giá> để đăng bán nhé.", threadID, messageID);
                }

                let myMsg = `🏪 ═══ [ CHARM BẠN ĐANG RAO BÁN ] ═══ 🏪\n`;
                myMsg += `Tổng cộng: ${myOrders.length} tin rao đang hoạt động\n━━━━━━━━━━━━━━━━━━━━\n`;
                myOrders.forEach(o => {
                    const cData = charmDb.find(c => c.id === o.charmId) || { name: o.charmId, bonusBigFish: 0, bonusBreakReduce: 0 };
                    myMsg += `[#${o.id}] ✨ ${cData.name}\n`;
                    myMsg += `   └ 💰 Giá: ${o.price.toLocaleString('vi-VN')}$ • 🐟 +${cData.bonusBigFish}% | 🛡️ -${cData.bonusBreakReduce}%\n`;
                });
                myMsg += `━━━━━━━━━━━━━━━━━━━━\n`;
                myMsg += `👉 Để rút lại món nào, hãy gõ: cauca cho huy <Mã> (VD: cauca cho huy ${myOrders[0].id})`;
                return api.sendMessage(myMsg, threadID, messageID);
            }

            // 5. XEM TOÀN BỘ CHỢ (PHÂN TRANG 15 ITEM / TRANG)
            const itemsPerPage = 15;
            const totalOrders = data.globalState.market.length;
            const totalPages = Math.ceil(totalOrders / itemsPerPage) || 1;

            let page = parseInt(args[1]) || 1;
            if (page < 1) page = 1;
            if (page > totalPages) page = totalPages;

            const startIndex = (page - 1) * itemsPerPage;
            const pageOrders = data.globalState.market.slice(startIndex, startIndex + itemsPerPage);

            let marketMsg = `🏪 ═══ [ CHỢ GIAO DỊCH CHARM ] ═══ 🏪\n`;
            marketMsg += `📄 Trang [${page}/${totalPages}] • Đang bày bán: ${totalOrders} Charm\n━━━━━━━━━━━━━━━━━━━━\n`;

            if (totalOrders === 0) {
                marketMsg += `Hiện tại Chợ đang trống, chưa có ai đăng bán Charm nào!\n\n`;
                marketMsg += `💡 Cách đăng bán Charm kiếm tiền:\n`;
                marketMsg += `• Reply 'ban' hoặc gõ 'cauca cho ban' để xem danh sách Charm trong túi và chọn giá bán.\n`;
                marketMsg += `• Hoặc gõ trực tiếp: cauca cho ban <ID_Charm> <Giá>`;
            } else {
                pageOrders.forEach(order => {
                    const cInfo = charmDb.find(c => c.id === order.charmId) || { name: order.charmId, bonusBigFish: 0, bonusBreakReduce: 0 };
                    const isMine = String(order.sellerID) === String(senderID);
                    const tag = isMine ? ' 👤 [CỦA BẠN]' : '';
                    marketMsg += `[#${order.id}] ✨ ${cInfo.name}${tag}\n`;
                    marketMsg += `   ├ 💰 Giá: ${order.price.toLocaleString('vi-VN')}$\n`;
                    marketMsg += `   ├ 📊 Buff: +${cInfo.bonusBigFish}% cá to • -${cInfo.bonusBreakReduce}% đứt dây\n`;
                    marketMsg += `   └ 🧑 Người bán: ${order.sellerName || ('ID ' + String(order.sellerID).slice(-4))}\n`;
                });

                marketMsg += `━━━━━━━━━━━━━━━━━━━━\n`;
                marketMsg += `👉 Mua Charm: reply 'mua <Mã>' (VD: mua ${pageOrders[0].id})\n`;
                marketMsg += `👉 Hủy rao bán: reply 'huy <Mã>' (VD: huy ${pageOrders[0].id})\n`;
                marketMsg += `👉 Đăng bán Charm: reply 'ban' hoặc gõ 'cauca cho ban'\n`;
                if (totalPages > 1) {
                    marketMsg += `👉 Chuyển trang: reply 'next'/'prev' hoặc 'page <số>'\n`;
                }
            }

            return api.sendMessage(marketMsg, threadID, (error, info) => {
                if (error || !info) return;
                global.client.handleReply.push({
                    type: "cauca_cho",
                    name: module.exports.config.name,
                    author: senderID,
                    messageID: info.messageID,
                    page: page,
                    totalPages: totalPages
                });
            }, messageID);
        }


        // ========================================================
        // CHỨC NĂNG 20: CHẾ TẠO 25 CẦN CÂU ẨN TỪ NGUYÊN LIỆU ĐẠI DƯƠNG
        // ========================================================
        if (command === 'chetao' || command === 'che' || command === 'craft') {
            const sub = args[1] ? String(args[1]).trim().toLowerCase() : '';
            const isPage = sub === 'page' || sub === 'trang';
            let page = 1;
            if (isPage) page = parseInt(args[2]) || 1;

            // Kiểm tra xem người dùng có yêu cầu chế tạo một cần cụ thể không
            let targetRodId = null;
            if (sub && !isPage) {
                if (sub.startsWith('s')) {
                    targetRodId = sub;
                } else if (!isNaN(parseInt(sub)) && parseInt(sub) >= 1 && parseInt(sub) <= 25) {
                    targetRodId = 's' + parseInt(sub);
                }
            }

            // Nếu người dùng yêu cầu chế tạo 1 cần cụ thể
            if (targetRodId) {
                const rodToCraft = secretRodsDb.find(r => r.id === targetRodId);
                if (!rodToCraft) {
                    return api.sendMessage(`❌ Không tìm thấy Cần Ẩn mang mã [${targetRodId}]! Vui lòng chọn từ s1 đến s25.`, threadID, messageID);
                }

                if (userState.ownedRods && userState.ownedRods[targetRodId]) {
                    return api.sendMessage(`⚠️ Bạn đã chế tạo và sở hữu ${rodToCraft.name} (${targetRodId}) rồi!\n👉 Hãy dùng lệnh 'cauca choncan ${targetRodId}' để trang bị nhé.`, threadID, messageID);
                }

                // Kiểm tra nguyên liệu
                if (!userState.materials) userState.materials = {};
                let missingMats = [];
                rodToCraft.materials.forEach(req => {
                    const have = userState.materials[req.id] || 0;
                    if (have < req.count) {
                        const mInfo = materialDb.find(m => m.id === req.id) || { name: req.id, icon: '📦' };
                        missingMats.push({ mInfo, have, need: req.count, missing: req.count - have });
                    }
                });

                if (missingMats.length > 0) {
                    let failMsg = `❌ BẠN CHƯA ĐỦ NGUYÊN LIỆU ĐỂ CHẾ TẠO ${rodToCraft.secretName}!\n━━━━━━━━━━━━━━━━━━━━\n`;
                    failMsg += `📜 Các nguyên liệu còn thiếu:\n`;
                    missingMats.forEach(item => {
                        failMsg += `• ${item.mInfo.icon} ${item.mInfo.name}: Có ${item.have}/${item.need} (Thiếu ${item.missing} cái)\n`;
                    });
                    failMsg += `━━━━━━━━━━━━━━━━━━━━\n`;
                    failMsg += `💡 Mẹo: Đi câu cá ở các vùng biển sâu để nhặt nguyên liệu, hoặc ghé Chợ Vật Phẩm ('cauca chovp') để mua gom từ người chơi khác!`;
                    return api.sendMessage(failMsg, threadID, messageID);
                }

                // Kiểm tra tiền phí thợ rèn
                if (userMoney < rodToCraft.cost) {
                    return api.sendMessage(`❌ Bạn không đủ tiền trả phí thợ rèn để chế tạo ${rodToCraft.secretName}!\n💰 Chi phí cần: ${rodToCraft.cost.toLocaleString('vi-VN')}$\n💳 Số dư của bạn: ${userMoney.toLocaleString('vi-VN')}$`, threadID, messageID);
                }

                // Tiến hành chế tạo thành công
                await Currencies.decreaseMoney(senderID, rodToCraft.cost);
                rodToCraft.materials.forEach(req => {
                    userState.materials[req.id] -= req.count;
                    if (userState.materials[req.id] <= 0) delete userState.materials[req.id];
                });

                if (!userState.ownedRods) userState.ownedRods = {};
                userState.ownedRods[targetRodId] = {
                    id: targetRodId,
                    currentDurability: rodToCraft.maxDurability,
                    charms: []
                };

                if (!userState.craftedSecretRods) userState.craftedSecretRods = [];
                if (!userState.craftedSecretRods.includes(targetRodId)) {
                    userState.craftedSecretRods.push(targetRodId);
                }

                // Tự động trang bị cần mới chế tạo
                userState.rod = userState.ownedRods[targetRodId];
                saveData(data);

                let successMsg = `🎉🎉 CHẾ TẠO THÀNH CÔNG CẦN CÂU BÍ TRUYỀN! 🎉🎉\n━━━━━━━━━━━━━━━━━━━━\n`;
                successMsg += `🔮 Sức mạnh phong ấn đã được giải khai, lộ diện chân thân:\n\n`;
                successMsg += `🏷️ TÊN THẬT: ${rodToCraft.icon} ${rodToCraft.name} [${targetRodId.toUpperCase()}]\n`;
                successMsg += `🛡️ Độ bền tối đa: ${rodToCraft.maxDurability} điểm\n`;
                successMsg += `⚖️ Sức chịu tải: ${rodToCraft.maxTension.toLocaleString('vi-VN')} kg\n`;
                successMsg += `📈 Tỷ lệ bắt cá to: +${rodToCraft.bigFishRate}%\n`;
                successMsg += `🌟 Khe khảm Charm: Mở rộng lên tới ${rodToCraft.maxCharmSlots} khe!\n`;
                successMsg += `🔮 NỘI TẠI ĐỘC QUYỀN:\n   └ ${rodToCraft.perkDesc}\n`;
                successMsg += `━━━━━━━━━━━━━━━━━━━━\n`;
                successMsg += `✨ Chiếc cần thần bí này đã được TỰ ĐỘNG TRANG BỊ cho bạn!\n`;
                successMsg += `👉 Hãy gõ 'cauca cau' để xuất phát đi săn những siêu quái vật đại dương ngay bây giờ!`;

                return api.sendMessage(successMsg, threadID, messageID);
            }

            // HIỂN THỊ DANH SÁCH 25 CẦN ẨN (15 CẦN / TRANG)
            const itemsPerPage = 15;
            const totalRods = secretRodsDb.length;
            const totalPages = Math.ceil(totalRods / itemsPerPage) || 1;

            if (page < 1) page = 1;
            if (page > totalPages) page = totalPages;

            const startIndex = (page - 1) * itemsPerPage;
            const pageRods = secretRodsDb.slice(startIndex, startIndex + itemsPerPage);

            let craftMsg = `🔮 ═══ [ LÒ RÈN: 25 CẦN CÂU ẨN BÍ TRUYỀN ] ═══ 🔮\n`;
            craftMsg += `📄 Trang [${page}/${totalPages}] • Cần bí ẩn, chỉ số khủng không bán ở Shop\n━━━━━━━━━━━━━━━━━━━━\n`;

            if (!userState.materials) userState.materials = {};

            pageRods.forEach(r => {
                const isCrafted = userState.ownedRods && userState.ownedRods[r.id];
                if (isCrafted) {
                    craftMsg += `[${r.id}] ✨ ${r.icon} ${r.name} ⭐ [ĐÃ CHẾ TẠO]\n`;
                    craftMsg += `   ├ 🛡️ Bền: ${r.maxDurability} • ⚖️ Tải: ${r.maxTension.toLocaleString('vi-VN')}kg • 🐟 +${r.bigFishRate}%\n`;
                    craftMsg += `   ├ 🌟 Khe Charm: ${r.maxCharmSlots} khe • 🔮 ${r.perkDesc}\n`;
                    craftMsg += `   └ 💡 Đang sở hữu, có thể đổi dùng qua 'cauca choncan ${r.id}'\n\n`;
                } else {
                    craftMsg += `[${r.id}] 🔒 ${r.secretName}\n`;
                    craftMsg += `   ├ 💰 Phí thợ rèn: ${r.cost.toLocaleString('vi-VN')}$\n`;
                    craftMsg += `   ├ ❓ Thông số & Kỹ năng: ❓❓❓ (Bí ẩn)\n`;
                    craftMsg += `   └ 📜 Nguyên liệu (${r.materials.length} loại):\n`;

                    r.materials.forEach(req => {
                        const mInfo = materialDb.find(m => m.id === req.id) || { name: req.id, icon: '📦' };
                        const have = userState.materials[req.id] || 0;
                        const statusTag = have >= req.count ? '✅' : `❌ (thiếu ${req.count - have})`;
                        craftMsg += `      • ${mInfo.icon} ${mInfo.name}: ${have}/${req.count} ${statusTag}\n`;
                    });
                    craftMsg += `\n`;
                }
            });

            craftMsg += `━━━━━━━━━━━━━━━━━━━━\n`;
            craftMsg += `👉 Chế tạo Cần: reply ID cần (VD: ${pageRods[0].id} hoặc 1) hoặc gõ 'cauca chetao <ID>'\n`;
            craftMsg += `👉 Mua bán nguyên liệu: gõ 'cauca chovp' (Chợ Vật Phẩm)\n`;
            if (totalPages > 1) {
                craftMsg += `👉 Chuyển trang: reply 'next'/'prev' hoặc 'page <số>'`;
            }

            return api.sendMessage(craftMsg, threadID, (error, info) => {
                if (error || !info) return;
                global.client.handleReply.push({
                    type: "cauca_chetao",
                    name: module.exports.config.name,
                    author: senderID,
                    messageID: info.messageID,
                    page: page,
                    totalPages: totalPages
                });
            }, messageID);
        }

        // ========================================================
        // CHỨC NĂNG 21: CHỢ VẬT PHẨM NGUYÊN LIỆU RIÊNG BIỆT (P2P MATERIAL MARKET)
        // ========================================================
        if (command === 'chovp' || command === 'chopk' || command === 'marketvp') {
            if (!Array.isArray(data.globalState.materialMarket)) data.globalState.materialMarket = [];
            if (!data.globalState.nextMaterialMarketId) data.globalState.nextMaterialMarketId = 1;

            const sub = (args[1] || '').toLowerCase();

            // 1. ĐĂNG BÁN NGUYÊN LIỆU: cauca chovp ban [ID_Vật_phẩm] [Số_lượng] [Tổng_giá]
            if (sub === 'ban' || sub === 'sell' || sub === 'dang' || sub === 'ban_page') {
                const isPage = sub === 'ban_page' || (args[2] && (args[2].toLowerCase() === 'page' || args[2].toLowerCase() === 'trang'));
                let page = 1;
                if (sub === 'ban_page') page = parseInt(args[2]) || 1;
                else if (args[2] && (args[2].toLowerCase() === 'page' || args[2].toLowerCase() === 'trang')) page = parseInt(args[3]) || 1;

                if (!args[2] || isPage) {
                    if (!userState.materials) userState.materials = {};
                    const availableMatKeys = Object.keys(userState.materials).filter(k => userState.materials[k] > 0);

                    if (availableMatKeys.length === 0) {
                        return api.sendMessage("🎒 Túi đồ của bạn hiện chưa có nguyên liệu nào để bán!\n👉 Hãy đi câu cá ở các khu vực biển sâu ('cauca cau') để nhặt nguyên liệu nhé.", threadID, messageID);
                    }

                    const itemsPerPage = 15;
                    const totalPages = Math.ceil(availableMatKeys.length / itemsPerPage) || 1;
                    if (page < 1) page = 1;
                    if (page > totalPages) page = totalPages;

                    const startIndex = (page - 1) * itemsPerPage;
                    const pageKeys = availableMatKeys.slice(startIndex, startIndex + itemsPerPage);

                    let listMsg = `🏷️ ═══ [ ĐĂNG BÁN NGUYÊN LIỆU LÊN CHỢ ] ═══ 🏷️\n`;
                    listMsg += `📄 Trang [${page}/${totalPages}] • Bạn đang có ${availableMatKeys.length} loại nguyên liệu\n━━━━━━━━━━━━━━━━━━━━\n`;

                    pageKeys.forEach(mId => {
                        const mData = materialDb.find(m => m.id === mId) || { name: mId, icon: '📦', desc: '' };
                        const count = userState.materials[mId];
                        listMsg += `[ ${mId} ] ${mData.icon} ${mData.name}\n`;
                        listMsg += `   └ Đang có: ${count} cái • ${mData.desc}\n`;
                    });

                    listMsg += `━━━━━━━━━━━━━━━━━━━━\n`;
                    listMsg += `👉 Hãy reply tin nhắn này với: <ID_Vật_Phẩm> <Số_Lượng> <Tổng_Giá_Bán>\n`;
                    listMsg += `💡 Ví dụ: ${pageKeys[0]} 5 50000000 (Bán 5 cái ${pageKeys[0]} với tổng giá 50.000.000$)\n`;
                    listMsg += `(Lưu ý: Giá bán tối thiểu 1.000$, tối đa 10 nghìn tỷ)\n`;
                    if (totalPages > 1) {
                        listMsg += `👉 Reply 'next' (n) / 'prev' (p) hoặc 'page <số>' để chuyển trang`;
                    }

                    return api.sendMessage(listMsg, threadID, (error, info) => {
                        if (error || !info) return;
                        global.client.handleReply.push({
                            type: "cauca_chovp_dangban",
                            name: module.exports.config.name,
                            author: senderID,
                            messageID: info.messageID,
                            page: page,
                            totalPages: totalPages
                        });
                    }, messageID);
                }

                // Xử lý đăng bán khi có đủ: ID_Vật_Phẩm, Số_Lượng, Giá_Bán
                const targetMatId = (args[2] || '').toLowerCase();
                const mData = materialDb.find(m => m.id === targetMatId);
                if (!mData) {
                    return api.sendMessage(`❌ ID Vật phẩm [${targetMatId}] không hợp lệ! Vui lòng chọn từ vp1 đến vp30.\n👉 Gõ 'cauca vp' để xem danh sách nguyên liệu trong túi.`, threadID, messageID);
                }

                const sellCount = parseInt(args[3]);
                if (isNaN(sellCount) || sellCount <= 0) {
                    return api.sendMessage("❌ Số lượng đăng bán phải là số nguyên dương lớn hơn 0!\n👉 Ví dụ: cauca chovp ban " + targetMatId + " 5 50000000", threadID, messageID);
                }

                if (!userState.materials || (userState.materials[targetMatId] || 0) < sellCount) {
                    const have = (userState.materials && userState.materials[targetMatId]) || 0;
                    return api.sendMessage(`❌ Bạn không có đủ ${mData.name}! Đang có: ${have} cái, muốn bán: ${sellCount} cái.`, threadID, messageID);
                }

                const price = parseInt(args[4]);
                if (isNaN(price) || price < 1000) {
                    return api.sendMessage("❌ Giá bán không hợp lệ! Giá niêm yết tối thiểu là 1.000$.\n👉 Ví dụ: cauca chovp ban " + targetMatId + " " + sellCount + " 50000000", threadID, messageID);
                }
                if (price > 10000000000000) {
                    return api.sendMessage("❌ Giá bán tối đa là 10.000.000.000.000$ (10 nghìn tỷ)!", threadID, messageID);
                }

                // Trừ vật phẩm trong túi người bán
                userState.materials[targetMatId] -= sellCount;
                if (userState.materials[targetMatId] <= 0) delete userState.materials[targetMatId];

                let senderName = "Người chơi";
                try {
                    const uInfo = await Users.getData(senderID);
                    if (uInfo && uInfo.name) senderName = uInfo.name;
                } catch (_) { }

                const orderId = data.globalState.nextMaterialMarketId++;
                data.globalState.materialMarket.push({
                    id: orderId,
                    sellerID: senderID,
                    sellerName: senderName,
                    matId: targetMatId,
                    count: sellCount,
                    price: price,
                    createdAt: Date.now()
                });

                saveData(data);

                let postMsg = `🎉 ĐĂNG BÁN NGUYÊN LIỆU THÀNH CÔNG!\n━━━━━━━━━━━━━━━━━━━━\n`;
                postMsg += `✨ Vật phẩm: ${mData.icon} ${mData.name}\n`;
                postMsg += `📦 Số lượng: ${sellCount} cái\n`;
                postMsg += `💰 Tổng giá niêm yết: ${price.toLocaleString('vi-VN')}$ (~ ${Math.round(price / sellCount).toLocaleString('vi-VN')}$/cái)\n`;
                postMsg += `🏷️ Mã tin rao: #${orderId}\n`;
                postMsg += `━━━━━━━━━━━━━━━━━━━━\n`;
                postMsg += `👉 Vật phẩm đã được đưa lên Chợ Vật Phẩm ('cauca chovp'). Khi có người mua, tiền sẽ tự động chuyển vào tài khoản của bạn!\n`;
                postMsg += `💡 Rút lại vật phẩm về túi: gõ 'cauca chovp huy ${orderId}'`;

                return api.sendMessage(postMsg, threadID, messageID);
            }

            // 2. MUA NGUYÊN LIỆU: cauca chovp mua <Mã_Đơn>
            if (sub === 'mua' || sub === 'buy') {
                const rawId = String(args[2] || '').replace('#', '').replace('v', '').replace('V', '').trim();
                const targetId = parseInt(rawId);
                if (isNaN(targetId)) {
                    return api.sendMessage("❌ Vui lòng nhập đúng Mã tin rao cần mua! Ví dụ: cauca chovp mua 1", threadID, messageID);
                }

                const orderIndex = data.globalState.materialMarket.findIndex(o => o.id === targetId);
                if (orderIndex === -1) {
                    return api.sendMessage(`❌ Tin rao mang mã #${targetId} không tồn tại hoặc đã được người khác mua mất rồi!`, threadID, messageID);
                }

                const order = data.globalState.materialMarket[orderIndex];

                if (String(order.sellerID) === String(senderID)) {
                    return api.sendMessage(`❌ Bạn không thể tự mua vật phẩm do chính mình đăng bán! Nếu muốn rút lại về túi đồ, hãy gõ: cauca chovp huy ${order.id}`, threadID, messageID);
                }

                if (userMoney < order.price) {
                    return api.sendMessage(`❌ Bạn không đủ tiền để mua lô vật phẩm này! Giá bán là ${order.price.toLocaleString('vi-VN')}$, nhưng bạn chỉ có ${userMoney.toLocaleString('vi-VN')}$.`, threadID, messageID);
                }

                // Thực hiện giao dịch
                await Currencies.decreaseMoney(senderID, order.price);
                await Currencies.increaseMoney(order.sellerID, order.price);

                if (!userState.materials) userState.materials = {};
                userState.materials[order.matId] = (userState.materials[order.matId] || 0) + order.count;

                data.globalState.materialMarket.splice(orderIndex, 1);
                saveData(data);

                const mData = materialDb.find(m => m.id === order.matId) || { name: order.matId, icon: '📦' };

                let buyMsg = `🎉 MUA NGUYÊN LIỆU THÀNH CÔNG!\n━━━━━━━━━━━━━━━━━━━━\n`;
                buyMsg += `✨ Vật phẩm: ${mData.icon} ${mData.name}\n`;
                buyMsg += `📦 Số lượng: +${order.count} cái\n`;
                buyMsg += `💸 Số tiền thanh toán: ${order.price.toLocaleString('vi-VN')}$\n`;
                buyMsg += `🧑 Người bán: ${order.sellerName || ('UID ' + String(order.sellerID).slice(-4))}\n`;
                buyMsg += `━━━━━━━━━━━━━━━━━━━━\n`;
                buyMsg += `📦 Vật phẩm đã được chuyển an toàn vào túi đồ của bạn!\n👉 Dùng lệnh 'cauca chetao' để chế tạo Cần Ẩn hoặc 'cauca vp' để kiểm tra túi.`;

                return api.sendMessage(buyMsg, threadID, messageID);
            }

            // 3. HỦY TIN RAO NGUYÊN LIỆU: cauca chovp huy <Mã_Đơn>
            if (sub === 'huy' || sub === 'cancel' || sub === 'xoa') {
                const rawId = String(args[2] || '').replace('#', '').replace('v', '').replace('V', '').trim();
                const targetId = parseInt(rawId);
                if (isNaN(targetId)) {
                    return api.sendMessage("❌ Vui lòng nhập đúng Mã tin rao cần hủy! Ví dụ: cauca chovp huy 1", threadID, messageID);
                }

                const orderIndex = data.globalState.materialMarket.findIndex(o => o.id === targetId);
                if (orderIndex === -1) {
                    return api.sendMessage(`❌ Tin rao mang mã #${targetId} không tồn tại trên Chợ Vật Phẩm!`, threadID, messageID);
                }

                const order = data.globalState.materialMarket[orderIndex];

                if (String(order.sellerID) !== String(senderID)) {
                    return api.sendMessage("❌ Bạn không phải là chủ nhân của tin rao này nên không thể hủy!", threadID, messageID);
                }

                // Hoàn lại vật phẩm cho người bán
                if (!userState.materials) userState.materials = {};
                userState.materials[order.matId] = (userState.materials[order.matId] || 0) + order.count;

                data.globalState.materialMarket.splice(orderIndex, 1);
                saveData(data);

                const mData = materialDb.find(m => m.id === order.matId) || { name: order.matId, icon: '📦' };
                return api.sendMessage(`✅ Bạn đã hủy tin rao #${order.id} thành công! ${order.count}x ${mData.icon} ${mData.name} đã được hoàn trả về túi đồ của bạn.`, threadID, messageID);
            }

            // 4. XEM TIN CỦA TÔI: cauca chovp cuatoi
            if (sub === 'cuatoi' || sub === 'my') {
                const myOrders = data.globalState.materialMarket.filter(o => String(o.sellerID) === String(senderID));
                if (myOrders.length === 0) {
                    return api.sendMessage("📋 Bạn hiện không có tin rao bán nguyên liệu nào trên Chợ!\n👉 Để đăng bán: gõ 'cauca chovp ban'", threadID, messageID);
                }

                let myMsg = `📋 ═══ [ TIN RAO NGUYÊN LIỆU CỦA BẠN ] ═══ 📋\n━━━━━━━━━━━━━━━━━━━━\n`;
                myOrders.forEach(o => {
                    const mInfo = materialDb.find(m => m.id === o.matId) || { name: o.matId, icon: '📦' };
                    myMsg += `[#${o.id}] ${mInfo.icon} ${mInfo.name} x${o.count}\n`;
                    myMsg += `   └ 💰 Giá: ${o.price.toLocaleString('vi-VN')}$ (~ ${Math.round(o.price / o.count).toLocaleString('vi-VN')}$/cái)\n`;
                    myMsg += `   └ 💡 Hủy tin: gõ 'cauca chovp huy ${o.id}'\n\n`;
                });
                return api.sendMessage(myMsg, threadID, messageID);
            }

            // 5. XEM TOÀN BỘ CHỢ VẬT PHẨM (PHÂN TRANG 15 ITEM / TRANG)
            const itemsPerPage = 15;
            const totalOrders = data.globalState.materialMarket.length;
            const totalPages = Math.ceil(totalOrders / itemsPerPage) || 1;

            let page = parseInt(args[1]) || 1;
            if (page < 1) page = 1;
            if (page > totalPages) page = totalPages;

            const startIndex = (page - 1) * itemsPerPage;
            const pageOrders = data.globalState.materialMarket.slice(startIndex, startIndex + itemsPerPage);

            let marketMsg = `🪵 ═══ [ CHỢ GIAO DỊCH VẬT PHẨM NGUYÊN LIỆU ] ═══ 🪵\n`;
            marketMsg += `📄 Trang [${page}/${totalPages}] • Đang rao bán: ${totalOrders} gói nguyên liệu\n━━━━━━━━━━━━━━━━━━━━\n`;

            if (totalOrders === 0) {
                marketMsg += `Hiện tại Chợ Vật Phẩm đang trống, chưa có ai đăng bán nguyên liệu nào!\n\n`;
                marketMsg += `💡 Cách đăng bán nguyên liệu kiếm tiền:\n`;
                marketMsg += `• Reply 'ban' hoặc gõ 'cauca chovp ban' để xem danh sách nguyên liệu trong túi.\n`;
                marketMsg += `• Hoặc gõ trực tiếp: cauca chovp ban <ID_Vật_Phẩm> <Số_Lượng> <Tổng_Giá>`;
            } else {
                pageOrders.forEach(order => {
                    const mInfo = materialDb.find(m => m.id === order.matId) || { name: order.matId, icon: '📦' };
                    const isMine = String(order.sellerID) === String(senderID);
                    const tag = isMine ? ' 👤 [CỦA BẠN]' : '';
                    marketMsg += `[#${order.id}] ${mInfo.icon} ${mInfo.name} x${order.count}${tag}\n`;
                    marketMsg += `   ├ 💰 Giá: ${order.price.toLocaleString('vi-VN')}$ (~ ${Math.round(order.price / order.count).toLocaleString('vi-VN')}$/cái)\n`;
                    marketMsg += `   └ 🧑 Người bán: ${order.sellerName || ('ID ' + String(order.sellerID).slice(-4))}\n`;
                });

                marketMsg += `━━━━━━━━━━━━━━━━━━━━\n`;
                marketMsg += `👉 Mua: reply 'mua <Mã>' (VD: mua ${pageOrders[0].id}) hoặc '<Mã>'\n`;
                marketMsg += `👉 Hủy rao bán: reply 'huy <Mã>' (VD: huy ${pageOrders[0].id})\n`;
                marketMsg += `👉 Đăng bán: reply 'ban' hoặc gõ 'cauca chovp ban'\n`;
                if (totalPages > 1) {
                    marketMsg += `👉 Chuyển trang: reply 'next'/'prev' hoặc 'page <số>'`;
                }
            }

            return api.sendMessage(marketMsg, threadID, (error, info) => {
                if (error || !info) return;
                global.client.handleReply.push({
                    type: "cauca_chovp",
                    name: module.exports.config.name,
                    author: senderID,
                    messageID: info.messageID,
                    page: page,
                    totalPages: totalPages
                });
            }, messageID);
        }

        // ========================================================
        // CHỨC NĂNG 22: TÚI NGUYÊN LIỆU ĐANG SỞ HỮU (15 MÓN / TRANG)
        // ========================================================
        if (command === 'vp' || command === 'vatpham' || command === 'nguyenlieu') {
            if (!userState.materials) userState.materials = {};
            const ownedKeys = Object.keys(userState.materials).filter(k => userState.materials[k] > 0);

            if (ownedKeys.length === 0) {
                return api.sendMessage("🎒 Túi đồ của bạn hiện chưa có nguyên liệu nào!\n👉 Hãy đi câu cá ở các khu vực biển sâu ('cauca cau') để nhặt nguyên liệu, hoặc ghé Chợ Vật Phẩm ('cauca chovp') để mua sắm nhé.", threadID, messageID);
            }

            const itemsPerPage = 15;
            const totalPages = Math.ceil(ownedKeys.length / itemsPerPage) || 1;
            let page = parseInt(args[1]) || 1;
            if (page < 1) page = 1;
            if (page > totalPages) page = totalPages;

            const startIndex = (page - 1) * itemsPerPage;
            const pageKeys = ownedKeys.slice(startIndex, startIndex + itemsPerPage);

            let vpMsg = `🪵 ═══ [ KHO NGUYÊN LIỆU CỦA BẠN ] ═══ 🪵\n`;
            vpMsg += `📄 Trang [${page}/${totalPages}] • Đang sở hữu: ${ownedKeys.length} loại nguyên liệu\n━━━━━━━━━━━━━━━━━━━━\n`;

            pageKeys.forEach(mId => {
                const mInfo = materialDb.find(m => m.id === mId) || { name: mId, icon: '📦', desc: '' };
                const count = userState.materials[mId];
                vpMsg += `[${mId}] ${mInfo.icon} ${mInfo.name} : ${count} cái\n`;
                vpMsg += `   └ 📜 ${mInfo.desc}\n`;
            });

            vpMsg += `━━━━━━━━━━━━━━━━━━━━\n`;
            vpMsg += `👉 Chế tạo Cần Ẩn: gõ 'cauca chetao'\n`;
            vpMsg += `👉 Đăng bán lên chợ: gõ 'cauca chovp ban'\n`;
            if (totalPages > 1) {
                vpMsg += `👉 Chuyển trang: reply 'next'/'prev' hoặc 'page <số>'`;
            }

            return api.sendMessage(vpMsg, threadID, (error, info) => {
                if (error || !info) return;
                global.client.handleReply.push({
                    type: "cauca_vp",
                    name: module.exports.config.name,
                    author: senderID,
                    messageID: info.messageID,
                    page: page,
                    totalPages: totalPages
                });
            }, messageID);
        }

        if (command === 'dangbanvp' || command === 'banvp') {
            return module.exports.run({ event, api, args: ['chovp', 'ban', ...args.slice(1)], Currencies, Users });
        }

        if (command === 'cau') {
            if (fishingActive.get(senderID)) {
                return api.sendMessage("⚠️ Bạn đang câu cá rồi, vui lòng đợi cá cắn câu đã!", threadID, messageID);
            }
            const now = Date.now();
            const lastTime = lastFishTime.get(senderID) || 0;
            const cooldownTime = 15000; // 15 giây
            if (now - lastTime < cooldownTime) {
                const remaining = Math.ceil((cooldownTime - (now - lastTime)) / 1000);
                return api.sendMessage(`⚠️ Bạn cần nghỉ ngơi một chút! Hãy đợi ${remaining} giây nữa mới có thể tiếp tục câu cá.`, threadID, messageID);
            }

            if (!userState.rod) return api.sendMessage("⚠️ Bạn cần mua cần câu trước! Vào menu để mở shop.", threadID, messageID);
            const rodInfo = getRodInfo(userState.rod.id);
            if (!rodInfo) return api.sendMessage("❌ Dữ liệu cần câu bị lỗi!", threadID, messageID);
            if (userState.rod.currentDurability <= 0) return api.sendMessage("⚠️ Cần câu của bạn đã hỏng hoàn toàn! Vào menu để sửa.", threadID, messageID);
            if (userState.rod.currentDurability < 10) return api.sendMessage(`⚠️ Cần câu không đủ độ bền để câu cá (Mỗi lần câu cần 10 điểm, cần của bạn hiện chỉ còn ${userState.rod.currentDurability}/${rodInfo.maxDurability})! Vui lòng vào menu để sửa cần trước.`, threadID, messageID);
            if (!userState.zone) return api.sendMessage("⚠️ Bạn phải chọn khu vực câu trước! Vào menu để chọn.", threadID, messageID);
            const zoneInfo = zones.find(z => z.id === userState.zone);

            // Tính tổng sức mạnh từ Charm
            let totalBonusBigFish = 0;
            let totalBonusBreakReduce = 0;
            if (userState.rod.charms) {
                userState.rod.charms.forEach(cId => {
                    const cData = charmDb.find(c => c.id === cId);
                    if (cData) {
                        totalBonusBigFish += cData.bonusBigFish;
                        totalBonusBreakReduce += cData.bonusBreakReduce;
                    }
                });
            }

            // Tiêu thụ và cộng buff Mồi câu
            let usedBaitData = null;
            if (userState.activeBait) {
                const baitData = baitDb.find(b => b.id === userState.activeBait);
                if (baitData && userState.baits[userState.activeBait] > 0) {
                    usedBaitData = baitData;
                    totalBonusBigFish += baitData.bonusBigFish;
                    userState.baits[userState.activeBait] -= 1;

                    // Hết mồi tự động tháo
                    if (userState.baits[userState.activeBait] <= 0) {
                        userState.activeBait = null;
                    }
                } else {
                    userState.activeBait = null; // reset if invalid
                }
            }

            // Áp dụng Thời Tiết
            const weather = data.globalState.weather;
            let weatherRareBonus = 0;
            let weatherBreakMult = 1;
            let weatherWeightMult = 1;
            let wMsg = "";

            if (weather === 'nang') wMsg = "☀️ Trời nắng đẹp, mặt nước êm ả.";
            if (weather === 'mua') {
                wMsg = "🌧️ Trời đang mưa to, cá dễ cắn mồi hơn! (Tỷ lệ cá hiếm +10%)";
                weatherRareBonus = 10;
            }
            if (weather === 'bao') {
                wMsg = "⛈️ Bão lớn đổ bộ! Sóng to gió lớn! (Tỷ lệ cá hiếm +30%, Tỷ lệ đứt dây +50%)";
                weatherRareBonus = 30;
                weatherBreakMult = 1.5;
            }
            if (weather === 'suongmu') {
                wMsg = "🌫️ Sương mù dày đặc... (Cá to hơn 20%)";
                weatherWeightMult = 1.2;
            }

            fishingActive.set(senderID, true);
            saveData(data); // Lưu dữ liệu ngay lập tức để trừ mồi câu trên ổ cứng
            let msgCau = `[Thời tiết] ${wMsg}\n🎣 Bạn đã thả câu xuống nước... đang chờ cá cắn câu...`;
            if (usedBaitData) msgCau += `\n(Sử dụng: ${usedBaitData.name})`;
            api.sendMessage(msgCau, threadID, messageID);

            // Sinh ngẫu nhiên cá dựa theo tỷ lệ hiếm của khu vực, thời tiết và mồi câu
            let baitRareBonus = usedBaitData ? usedBaitData.bonusBigFish * 0.1 : 0;
            let isRareCatch = (Math.random() * 100) < (zoneInfo.rareRate + weatherRareBonus + baitRareBonus);
            const pool = fishes.filter(f => f.type === (isRareCatch ? 'rare' : 'normal'));
            const randomFish = pool[Math.floor(Math.random() * pool.length)] || fishes[0];

            let baseRng = Math.random();

            let weight = (-Math.log(1 - baseRng)) * 2 * zoneInfo.fishWeightMultiplier;
            weight *= weatherWeightMult; // Buff Sương mù

            // Cần xịn + Tác dụng Charm + Tác dụng Mồi làm cá to hơn
            let bigFishModifier = (rodInfo.bigFishRate + totalBonusBigFish) / 100;
            weight = weight * (1 + bigFishModifier);

            if (weight < 0.1) weight = 0.1;
            weight = parseFloat(weight.toFixed(2));

            let waitTimeSeconds = 5 + Math.floor(Math.min((weight / 50) * 15, 15));

            setTimeout(() => {
                fishingActive.set(senderID, false);
                lastFishTime.set(senderID, Date.now());

                let freshData = loadData();
                let freshUserState = freshData[senderID];
                if (!freshUserState) return;

                let breakChance = 0;
                if (weight > rodInfo.maxTension) {
                    let overWeight = weight - rodInfo.maxTension;
                    breakChance = Math.min((overWeight / rodInfo.maxTension) * 0.4 * zoneInfo.breakChanceMod, 0.7);
                } else {
                    breakChance = (weight / rodInfo.maxTension) * 0.03;
                }

                // Nội tại chống gãy cần của Cần Ẩn
                if (['s10', 's18', 's24', 's25'].includes(rodInfo.id)) {
                    breakChance = 0;
                } else if (['s3', 's4', 's21'].includes(rodInfo.id)) {
                    breakChance *= 0.5;
                }

                // Buff Bão lớn
                breakChance *= weatherBreakMult;

                // Trừ đi % chống đứt dây từ Charm
                breakChance = breakChance - (totalBonusBreakReduce / 100);
                if (breakChance < 0) breakChance = 0;

                let actualBreakRng = Math.random();

                if (actualBreakRng < breakChance) {
                    if (freshUserState.rod) {
                        freshUserState.rod.currentDurability -= 50;
                        if (freshUserState.rod.currentDurability < 0) freshUserState.rod.currentDurability = 0;
                    }
                    saveData(freshData);

                    return api.sendMessage(`💥 CĂNG QUÁ! DÂY ĐÃ ĐỨT!\nBạn vừa để sổng một con ${randomFish.name} nặng ${weight}kg vì nó vượt quá sức chịu tải của ${rodInfo.name}!\n⚠️ Cần câu bị giảm 50 độ bền! (Độ bền hiện tại: ${freshUserState.rod.currentDurability}/${rodInfo.maxDurability})`, threadID);
                } else {
                    if (freshUserState.rod) {
                        freshUserState.rod.currentDurability -= 10;
                        if (freshUserState.rod.currentDurability < 0) freshUserState.rod.currentDurability = 0;
                    }
                    const finalWeight = weight;
                    freshUserState.inventory.push({
                        name: randomFish.name,
                        weight: finalWeight,
                        type: randomFish.type
                    });

                    if (!freshUserState.biggestFish || finalWeight > freshUserState.biggestFish.weight) {
                        freshUserState.biggestFish = { name: randomFish.name, weight: finalWeight, type: randomFish.type };
                    }
                    if (randomFish.type === 'rare') {
                        freshUserState.totalRareCaught = (freshUserState.totalRareCaught || 0) + 1;
                    }

                    // TÍNH NĂNG NỘI TẠI CẦN CÂU ẨN
                    let extraFishCount = 0;
                    if (['s6', 's11', 's17', 's22', 's25'].includes(rodInfo.id)) {
                        const doubleCatchRate = rodInfo.id === 's25' ? 0.4 : 0.25;
                        if (Math.random() < doubleCatchRate) {
                            extraFishCount = 1;
                            freshUserState.inventory.push({
                                name: randomFish.name,
                                weight: finalWeight,
                                type: randomFish.type
                            });
                        }
                    }

                    // Độ bền hoàn lại nếu có nội tại bền bỉ
                    let duraLost = 10;
                    if (rodInfo.id === 's7') {
                        duraLost = 5;
                        if (freshUserState.rod) freshUserState.rod.currentDurability = Math.min(rodInfo.maxDurability, freshUserState.rod.currentDurability + 5);
                    } else if (['s24', 's25'].includes(rodInfo.id)) {
                        duraLost = 0;
                        if (freshUserState.rod) freshUserState.rod.currentDurability = Math.min(rodInfo.maxDurability, freshUserState.rod.currentDurability + 10);
                    } else if (rodInfo.id === 's15') {
                        if (freshUserState.rod) freshUserState.rod.currentDurability = Math.min(rodInfo.maxDurability, freshUserState.rod.currentDurability + 5);
                    }

                    // TỶ LỆ RƠI NGUYÊN LIỆU ĐẠI DƯƠNG
                    let matDropMsg = "";
                    let dropChance = 0.35;
                    if (['s13', 's23', 's25'].includes(rodInfo.id)) dropChance = 0.70;
                    if (Math.random() < dropChance) {
                        const currentZoneId = parseInt(freshUserState.zone) || 1;
                        const availableMats = materialDb.filter(m => m.minZone <= currentZoneId);
                        const dropPool = availableMats.length > 0 ? availableMats : materialDb.slice(0, 5);
                        const dropMat = dropPool[Math.floor(Math.random() * dropPool.length)];
                        let dropQty = 1;
                        if (['s23', 's25'].includes(rodInfo.id) && Math.random() < 0.5) dropQty = 2;

                        if (!freshUserState.materials) freshUserState.materials = {};
                        freshUserState.materials[dropMat.id] = (freshUserState.materials[dropMat.id] || 0) + dropQty;
                        matDropMsg = `\n🎁 [NHẶT ĐƯỢC VẬT PHẨM]: ${dropMat.icon} ${dropMat.name} x${dropQty}!`;
                    }

                    const expGained = randomFish.type === 'rare' ? 5 : 1;
                    const levelUp = gainExp(freshUserState, expGained);
                    saveData(freshData);

                    let fishMsgText = extraFishCount > 0 ? `🐟 2 con ${randomFish.name} (🌟 NỘI TẠI KÉP CÁ!)` : `🐟 1 con ${randomFish.name}`;
                    let duraStatusText = duraLost === 0 ? 'Bất hoại ✨ (Không tốn độ bền)' : `-${duraLost}`;

                    let catchMsg = `🎉 CÁ CẮN CÂU!\nSau ${waitTimeSeconds} giây kéo, bạn đã câu được:\n${fishMsgText}\n⚖️ Cân nặng: ${weight}kg\nChất lượng: ${randomFish.type === 'rare' ? 'Hiếm 🌟' : 'Thường'}\n🛡️ Độ bền cần: ${duraStatusText} (${freshUserState.rod.currentDurability}/${rodInfo.maxDurability})\nĐã thêm vào túi đồ.${matDropMsg}\n(Nhận được +${expGained} EXP kinh nghiệm)`;
                    if (levelUp) {
                        catchMsg += `\n\n🎉 CHÚC MỪNG! Bạn đã tăng lên Cấp độ ${freshUserState.level}! Hãy dùng lệnh chọn khu vực để xem những nơi câu mới đã mở khóa!`;
                    }
                    return api.sendMessage(catchMsg, threadID);
                }

            }, waitTimeSeconds * 1000);
            return;
        }

        // Default menu when typing `-cauca`
        let level = userState.level || 1;
        let exp = userState.exp || 0;
        let nextLevelExp = level * 100;
        let helpMsg = `🎣 == GAME CÂU CÁ == 🎣\n🌟 Cấp độ: ${level} (EXP: ${exp}/${nextLevelExp})\n\n`;
        helpMsg += "1. 🎣 Đi câu cá ngay\n";
        helpMsg += "2. 🎒 Xem túi đồ\n";
        helpMsg += "3. 🛒 Cửa Hàng Tổng Hợp (Cần, Mồi, Bẫy, Pet...)\n";
        helpMsg += "4. 💰 Bán tất cả cá lấy tiền\n";
        helpMsg += "5. 🛠 Sửa cần câu bị hỏng\n";
        helpMsg += "6. 🗺 Chọn khu vực câu\n";
        helpMsg += "7. ✨ Quản lý Charm (Gắn/Tháo/Ghép)\n";
        helpMsg += "8. 🪝 Quản lý Mồi câu\n";
        const maxTraps = Math.min(25, 3 + Math.floor(level / 10));
        helpMsg += `9. 🕸️ Quản lý Bẫy (Tối đa ${maxTraps} bẫy)\n`;
        helpMsg += "10. 🏆 Bảng Xếp Hạng (Top Cấp độ, Top Cá to, Top Cá hiếm)\n";
        helpMsg += "11. 🕵️ Trộm cá (Trộm ngẫu nhiên hoặc reply tin nhắn ai đó + 'cauca trom')\n";
        helpMsg += "12. 🔍 Xem chi tiết cần câu & Charm đang gắn\n";
        helpMsg += "13. 🔄 Chọn / Đổi cần câu đang sở hữu (Chuyển đổi tùy ý)\n";
        helpMsg += "14. 🏪 Chợ Giao Dịch Charm (Mua bán trao đổi Charm giữa người chơi)\n";
        helpMsg += "15. 🔮 Chế Tạo Cần Ẩn (Ghép 25 Cần Bí Truyền từ nguyên liệu)\n";
        helpMsg += "16. 🪵 Chợ Vật Phẩm (Mua bán trao đổi nguyên liệu giữa người chơi)\n";
        helpMsg += "17. 📦 Túi Nguyên Liệu (Xem kho vật phẩm chế tạo đang có)\n\n";
        helpMsg += "👉 Hãy reply (phản hồi) tin nhắn này với số tương ứng để chọn thao tác (1-17).\n";
        helpMsg += "(Dành cho Admin: gõ '-cauca admin reset' để xóa sạch dữ liệu Game)";

        return api.sendMessage(helpMsg, threadID, (error, info) => {
            if (error || !info) return;
            global.client.handleReply.push({
                type: "cauca_main",
                name: module.exports.config.name,
                author: senderID,
                messageID: info.messageID
            });
        });
    } catch (error) {
        console.error("Lỗi trong lệnh cauca:", error);
        return api.sendMessage("❌ Đã xảy ra lỗi hệ thống trong game câu cá: " + error.message, event.threadID, event.messageID);
    }
};

module.exports = {
    // Thời gian chờ cho từng giai đoạn (ms)
    timeout: {
        INPUT_WORD: 40000, // 40 giây để chọn và gửi từ bí mật
        DISCUSS: 120000,   // 2 phút để thảo luận và đưa gợi ý
        GUESS: 60000       // 1 phút để người chơi gửi dự đoán bí mật
    },

    // Danh sách các chủ đề đa dạng, gần gũi và thú vị
    topics: [
        {
            name: "Động vật",
            icon: "🐾",
            example: "con mèo, con chó, sư tử, cá voi, gấu trúc, khỉ, chim cánh cụt, voi, hổ, báo, thỏ, cá sấu, gà, vịt, bò, cá heo..."
        },
        {
            name: "Trái cây",
            icon: "🍎",
            example: "dưa hấu, sầu riêng, xoài, táo, chuối, cam, nho, thanh long, măng cụt, bưởi, dâu tây, chôm chôm, dứa, mít, bơ, đu đủ..."
        },
        {
            name: "Phương tiện giao thông",
            icon: "🚗",
            example: "xe máy, ô tô, máy bay, tàu hỏa, xe đạp, trực thăng, tàu thủy, xe buýt, tàu ngầm, xe tải, khinh khí cầu, xe cứu hỏa..."
        },
        {
            name: "Món ăn & Đồ uống",
            icon: "🍜",
            example: "phở, bún chả, bánh mì, trà sữa, cà phê, pizza, cơm tấm, nem rán, lẩu, bánh xèo, chè, hủ tiếu, xúc xích, sinh tố..."
        },
        {
            name: "Nghề nghiệp",
            icon: "💼",
            example: "bác sĩ, giáo viên, công an, phi công, ca sĩ, kỹ sư, đầu bếp, họa sĩ, luật sư, thợ may, lính cứu hỏa, lập trình viên..."
        },
        {
            name: "Đồ dùng sinh hoạt",
            icon: "🏠",
            example: "tủ lạnh, máy giặt, quạt điện, tivi, bàn ủi, nồi cơm điện, điều hòa, gương, đồng hồ, chổi, chảo, bình nước..."
        },
        {
            name: "Quốc gia & Địa danh",
            icon: "🌍",
            example: "Việt Nam, Nhật Bản, Hàn Quốc, Mỹ, Pháp, Anh, Trung Quốc, Thái Lan, Ý, Canada, Úc, Đức, Nga, Brazil, Singapore..."
        },
        {
            name: "Nhạc cụ & Nghệ thuật",
            icon: "🎸",
            example: "đàn guitar, đàn piano, đàn tranh, sáo trúc, trống, kèn harmonica, violin, đàn bầu, organ, microphone..."
        }
    ]
};

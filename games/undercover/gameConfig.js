module.exports = {
    // Thời gian chờ cho từng giai đoạn (ms)
    timeout: {
        DESCRIBE: 45000,  // 45 giây để mô tả
        DISCUSS: 120000, // 2 phút để thảo luận
        VOTE: 45000,      // 45 giây để vote (mặc định)
        GUESS: 45000      // 45 giây để Gián điệp đoán từ
    },
    
    // Danh sách các cặp từ khóa theo chủ đề
    wordPool: [
        { category: "Thức uống", pairs: [
            ["Coca Cola", "Pepsi"],
            ["Trà sữa", "Trà đào"],
            ["Cà phê", "Bạc xỉu"],
            ["Nước ép cam", "Nước ép quýt"],
            ["Rượu vang", "Champagne"],
            ["Bia", "Nước ngọt có ga"]
        ]},
        { category: "Ứng dụng/Công nghệ", pairs: [
            ["Facebook", "Zalo"],
            ["TikTok", "Youtube"],
            ["Shopee", "Lazada"],
            ["Messenger", "Telegram"],
            ["Grab", "Be"],
            ["iPhone", "Samsung"]
        ]},
        { category: "Động vật", pairs: [
            ["Con Hổ", "Con Báo"],
            ["Con Chó", "Con Sói"],
            ["Con Mèo", "Con Hổ"],
            ["Con Sư tử", "Con Hổ"],
            ["Cá mập", "Cá voi"],
            ["Con Khỉ", "Con Đười ươi"]
        ]},
        { category: "Ẩm thực", pairs: [
            ["Bún chả", "Bún đậu"],
            ["Phở bò", "Bún bò"],
            ["Pizza", "Hamburger"],
            ["KFC", "Lotteria"],
            ["Bánh mì", "Bánh bao"],
            ["Lẩu thái", "Lẩu riêu cua"]
        ]},
        { category: "Nghề nghiệp", pairs: [
            ["Bác sĩ", "Y tá"],
            ["Giáo viên", "Giảng viên"],
            ["Cảnh sát", "Bộ đội"],
            ["Ca sĩ", "Diễn viên"],
            ["Lập trình viên", "Kỹ sư"],
            ["Phi công", "Tiếp viên hàng không"]
        ]},
        { category: "Đồ gia dụng", pairs: [
            ["Tủ lạnh", "Máy giặt"],
            ["Lò vi sóng", "Lò nướng"],
            ["Bếp ga", "Bếp từ"],
            ["Quạt điện", "Điều hòa"],
            ["Tivi", "Máy tính bàn"]
        ]},
        { category: "Thể thao", pairs: [
            ["Bóng đá", "Bóng chuyền"],
            ["Cầu lông", "Tennis"],
            ["Bơi lội", "Lặn"],
            ["Chạy bộ", "Đi bộ nhanh"],
            ["Yoga", "Gym"]
        ]},
        { category: "Văn phòng phẩm", pairs: [
            ["Bút bi", "Bút chì"],
            ["Sổ tay", "Vở ghi"],
            ["Thước kẻ", "Compa"],
            ["Tẩy", "Bút xóa"],
            ["Giấy A4", "Giấy nháp"]
        ]}
    ]
};

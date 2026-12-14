/**
 * CONFIG.JS - Thiết lập hằng số, thư viện mẫu và danh mục vật tư
 */

window.APP_CONFIG = {
  // 1. Danh mục Mặt hàng Trái cây đông lạnh (IQF Frozen Fruits)
  // Tỉ trọng đóng gói bulk density (g/ml hoặc kg/m3 / 1000)
  DENSITY_PRESETS: [
    {
      id: 'mango_iqf_20x20',
      name: 'Xoài đông lạnh tạo hình 20 x 20 mm',
      category: 'Xoài IQF',
      cutSize: '20 x 20 mm',
      density: 0.52,
      unit: 'g/ml',
      note: 'Khối cắt lớn 20x20mm, độ rỗng giữa các viên ~48-50%, viên cứng không nén được, cần chừa miệng túi để hàn kín.'
    },
    {
      id: 'mango_iqf_15x15',
      name: 'Xoài đông lạnh 15 x 15 mm',
      category: 'Xoài IQF',
      cutSize: '15 x 15 mm',
      density: 0.58,
      unit: 'g/ml',
      note: 'Cắt hạt lựu vừa 15x15mm, xếp chặt vừa phải, quy cách xuất khẩu phổ biến nhất cho làm bánh và sinh tố.'
    },
    {
      id: 'mango_iqf_10x10',
      name: 'Xoài đông lạnh 10 x 10 mm',
      category: 'Xoài IQF',
      cutSize: '10 x 10 mm',
      density: 0.64,
      unit: 'g/ml',
      note: 'Hạt lựu nhỏ 10x10mm, xếp khít chặt ít khoảng hở không khí, tỉ trọng cao hơn.'
    },
    {
      id: 'dragon_fruit_15x15',
      name: 'Thanh long đỏ / trắng đông lạnh 15 x 15 mm',
      category: 'Thanh Long IQF',
      cutSize: '15 x 15 mm',
      density: 0.57,
      unit: 'g/ml',
      note: 'Hạt lựu 15x15mm, có thể thêm mạ băng glaze 5%.'
    },
    {
      id: 'pineapple_tidbits',
      name: 'Dứa (Thơm) đông lạnh cắt rẻ quạt / hạt lựu',
      category: 'Dứa IQF',
      cutSize: 'Tidbits / 15x15 mm',
      density: 0.55,
      unit: 'g/ml',
      note: 'Miếng cắt rẻ quạt 1/12 hoặc 1/16 hoặc hạt lựu.'
    },
    {
      id: 'avocado_dice_15x15',
      name: 'Bơ đông lạnh cắt hạt lựu 15 x 15 mm',
      category: 'Bơ IQF',
      cutSize: '15 x 15 mm',
      density: 0.56,
      unit: 'g/ml',
      note: 'Viên bơ sấy dẻo hoặc cấp đông nhanh IQF.'
    },
    {
      id: 'durian_chunks',
      name: 'Sầu riêng đông lạnh tách múi / thịt',
      category: 'Sầu Riêng IQF',
      cutSize: 'Múi thịt tự nhiên',
      density: 0.62,
      unit: 'g/ml',
      note: 'Múi lớn, hình dáng không đồng đều, độ phồng cao.'
    },
    {
      id: 'passion_fruit_cubes',
      name: 'Chanh dây đông lạnh dạng viên (Cubes)',
      category: 'Chanh Dây IQF',
      cutSize: 'Viên 20x20 mm',
      density: 0.68,
      unit: 'g/ml',
      note: 'Dịch quả cô đặc hoặc có hạt đúc khuôn viên.'
    },
    {
      id: 'banana_slices',
      name: 'Chuối đông lạnh cắt khoanh 15 - 20 mm',
      category: 'Chuối IQF',
      cutSize: 'Khoanh tròn dày 15-20 mm',
      density: 0.54,
      unit: 'g/ml',
      note: 'Khoanh chuối tròn cấp đông rời IQF.'
    },
    {
      id: 'custom',
      name: 'Tùy chỉnh (Tự nhập tay)',
      category: 'Tùy chỉnh',
      cutSize: '--',
      density: 0.55,
      unit: 'g/ml',
      note: 'Nhập tỉ trọng thực tế đo tại phòng QC nhà máy.'
    }
  ],

  // 2. Định nghĩa các loại Túi theo yêu cầu
  BAG_TYPES: {
    THREE_SIDE_SEAL: {
      id: 'three_side_seal',
      name: 'Túi 3 Biên (Flat Pouch)',
      shortName: '3 Biên',
      description: 'Hàn 3 cạnh viền (trái, phải, đáy), nạp hàng từ miệng trên rồi hàn nhiệt.',
      defaultParams: {
        width: 160,       // mm
        height: 240,      // mm
        gusset: 0,        // mm (không đáy)
        sealMargin: 8,    // mm biên hàn mỗi bên
        zipperOffset: 0,  // không có zipper
        tareWeight: 9     // gram (khối lượng vỏ túi)
      }
    },
    DOYPACK_ZIPPER: {
      id: 'doypack_zipper',
      name: 'Túi Doypack Zipper (Đáy đứng)',
      shortName: 'Doypack Zipper',
      description: 'Đáy elip bung xếp giúp túi tự đứng vững, có khóa zip miết miệng, sang trọng.',
      defaultParams: {
        width: 180,       // mm
        height: 260,      // mm
        gusset: 40,       // mm (độ sâu đáy xếp, bung ra ~80mm)
        sealMargin: 8,    // mm biên hàn 2 bên
        zipperOffset: 32, // mm từ miệng túi xuống tim khóa zip
        tareWeight: 14    // gram
      }
    },
    THREE_SIDE_ZIPPER: {
      id: 'three_side_zipper',
      name: 'Túi 3 Biên Zipper (Flat Zip Pouch)',
      shortName: '3 Biên Zipper',
      description: 'Túi 3 cạnh phẳng kèm khóa zip miết phía trên, mở miệng lấy hàng dễ dàng.',
      defaultParams: {
        width: 160,       // mm
        height: 250,      // mm
        gusset: 0,        // mm (không đáy xếp)
        sealMargin: 8,    // mm
        zipperOffset: 32, // mm từ miệng túi xuống khóa zip
        tareWeight: 11    // gram
      }
    },
    PILLOW: {
      id: 'pillow',
      name: 'Túi Gối (Pillow Pouch / Hàn Lưng)',
      shortName: 'Túi Gối (Pillow)',
      description: 'Túi hàn lưng giữa và dập nhiệt 2 đầu (trên/dưới), chuẩn đóng gói máy đứng tự động VFFS phổ biến.',
      defaultParams: {
        width: 160,       // mm (nửa chu vi túi)
        height: 240,      // mm (chiều dài túi)
        gusset: 0,        // mm (không đáy xếp)
        sealMargin: 12,   // mm biên hàn 2 đầu
        zipperOffset: 0,  // không có zipper
        tareWeight: 7     // gram (vỏ màng cuộn đóng gói tự động)
      }
    }
  },

  // 3. Danh sách Thùng Carton cho sẵn (Predefined Cartons)
  // Kích thước lọt lòng (Inner) & Kích thước phủ bì (Outer)
  DEFAULT_CARTONS: [
    {
      id: 'CT-S01',
      name: 'Thùng Tiết Kiệm S01 (Nhỏ)',
      innerLength: 320, innerWidth: 220, innerHeight: 180,
      outerLength: 335, outerWidth: 235, outerHeight: 195,
      boardType: '3 Lớp B (3mm)',
      tareWeight: 0.35, // kg
      maxWeight: 12,    // kg
      cost: 7500,       // VNĐ
      notes: 'Thích hợp gói 10 - 15 túi nhỏ'
    },
    {
      id: 'CT-M02',
      name: 'Thùng Tiêu Chuẩn M02 (Vừa 1)',
      innerLength: 380, innerWidth: 260, innerHeight: 220,
      outerLength: 395, outerWidth: 275, outerHeight: 235,
      boardType: '5 Lớp BC (7mm)',
      tareWeight: 0.48, // kg
      maxWeight: 16,    // kg
      cost: 9500,
      notes: 'Chuẩn đóng 15 - 20 gói cà phê 250g'
    },
    {
      id: 'CT-M03',
      name: 'Thùng Tiêu Chuẩn M03 (Vừa 2)',
      innerLength: 420, innerWidth: 300, innerHeight: 260,
      outerLength: 435, outerWidth: 315, outerHeight: 275,
      boardType: '5 Lớp BC (7mm)',
      tareWeight: 0.58, // kg
      maxWeight: 20,    // kg
      cost: 11500,
      notes: 'Đóng 20 - 24 túi 500g Doypack đứng'
    },
    {
      id: 'CT-L04',
      name: 'Thùng Đa Năng L04 (Trung Lớn)',
      innerLength: 480, innerWidth: 320, innerHeight: 280,
      outerLength: 495, outerWidth: 335, outerHeight: 295,
      boardType: '5 Lớp BC (7mm)',
      tareWeight: 0.70, // kg
      maxWeight: 24,    // kg
      cost: 13500,
      notes: 'Kích thước vàng chia khớp Pallet 1200x1000'
    },
    {
      id: 'CT-L05',
      name: 'Thùng Xuất Khẩu L05 (Lớn)',
      innerLength: 520, innerWidth: 360, innerHeight: 320,
      outerLength: 535, outerWidth: 375, outerHeight: 335,
      boardType: '5 Lớp BC (7mm)',
      tareWeight: 0.85, // kg
      maxWeight: 28,    // kg
      cost: 16000,
      notes: 'Đóng 30 - 40 túi hoặc túi 1kg'
    },
    {
      id: 'CT-XL06',
      name: 'Thùng Đại XL06 (Siêu Lớn)',
      innerLength: 600, innerWidth: 400, innerHeight: 350,
      outerLength: 615, outerWidth: 415, outerHeight: 365,
      boardType: '5 Lớp Heavy BC',
      tareWeight: 1.10, // kg
      maxWeight: 32,    // kg
      cost: 19500,
      notes: 'Khổ 600x400 chia chuẩn tuyệt đối Pallet'
    }
  ],

  // 4. Kích thước các loại Pallet cố định theo yêu cầu (1200x1000, 800x1200 & 800x1000)
  PALLET_TYPES: {
    PALLET_1200_1000: {
      id: 'pallet_1200_1000',
      name: 'Pallet 1200 x 1000 mm (Tiêu chuẩn Công nghiệp ISO)',
      shortName: 'Pallet 1200x1000',
      length: 1200,   // mm
      width: 1000,    // mm
      baseHeight: 150,// mm (độ cao đế gỗ)
      palletWeight: 20, // kg (tự trọng pallet gỗ)
      maxHeightDefault: 1650, // mm (tổng chiều cao cả hàng lẫn đế pallet)
      maxWeightDefault: 1000, // kg (tải trọng tối đa cho phép)
      color: '#d4a373'
    },
    PALLET_800_1200: {
      id: 'pallet_800_1200',
      name: 'Pallet 800 x 1200 mm (Tiêu chuẩn Châu Âu EUR 1 / EPAL)',
      shortName: 'Pallet 800x1200 (EUR)',
      length: 1200,   // mm
      width: 800,     // mm
      baseHeight: 144,// mm (độ cao chuẩn Euro Pallet)
      palletWeight: 25, // kg (tự trọng pallet gỗ EPAL tiêu chuẩn)
      maxHeightDefault: 1650, // mm
      maxWeightDefault: 1000, // kg
      color: '#b08968'
    },
    PALLET_800_1000: {
      id: 'pallet_800_1000',
      name: 'Pallet 800 x 1000 mm (Tiêu chuẩn Gọn / Euro Compact)',
      shortName: 'Pallet 800x1000',
      length: 1000,   // mm
      width: 800,     // mm
      baseHeight: 150,// mm
      palletWeight: 16, // kg
      maxHeightDefault: 1600, // mm
      maxWeightDefault: 800,  // kg
      color: '#c59b6c'
    }
  },

  // 5. Dung sai và tiêu chuẩn đóng gói
  TOLERANCE: {
    MIN_CARTON_CLEARANCE: 5,   // mm (khoảng hở tối thiểu lọt lòng)
    IDEAL_CARTON_CLEARANCE: 15,// mm (khoảng hở lý tưởng lọt lòng)
    MAX_CARTON_CLEARANCE: 40,  // mm (vượt quá mức này là thùng bị rộng)
    HEADSPACE_RATIO: 0.18,     // 18% thể tích trống trên miệng túi để hàn và lắc phẳng
    MAX_PALLET_OVERHANG: 0     // mm (mặc định nghiêm ngặt không nhô mép)
  },

  STORAGE_KEY_CARTONS: 'PACK_SIM_CUSTOM_CARTONS',
  STORAGE_KEY_FRUITS: 'PACK_SIM_FROZEN_FRUITS',
  STORAGE_KEY_LAST_STATE: 'PACK_SIM_SAVED_STATE'
};

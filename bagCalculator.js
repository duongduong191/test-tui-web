/**
 * BAGCALCULATOR.JS - Động cơ tính toán dung tích, kích thước phồng và kiểm tra túi
 */

const BagCalculator = {
  /**
   * Tính toán kiểm tra thể tích và kích thước phồng của túi
   * @param {Object} params - Các tham số túi và sản phẩm
   * @returns {Object} Kết quả phân tích chi tiết
   */
  calculateBag(params) {
    const {
      bagTypeId,          // 'three_side_seal' | 'doypack_zipper' | 'three_side_zipper'
      width,              // Chiều rộng túi phẳng (mm)
      height,             // Chiều cao túi phẳng (mm)
      gusset = 0,         // Độ sâu đáy xếp (mm, chỉ dành cho doypack)
      sealMargin = 8,     // Biên hàn mép (mm)
      zipperOffset = 0,   // Khoảng cách từ miệng đến zipper (mm)
      netWeight,          // Khối lượng tịnh sản phẩm (g)
      density,            // Tỉ trọng sản phẩm (g/ml)
      bagTareWeight = 10, // Khối lượng vỏ bao bì (g)
      customFilled = null // Kích thước phồng tùy chỉnh nếu người dùng ghi đè {l, w, h}
    } = params;

    // 1. Thể tích sản phẩm yêu cầu (ml = cm3)
    const productVolume = netWeight / (density > 0 ? density : 0.5);

    // 2. Kích thước hữu dụng bên trong
    let usableWidth = Math.max(10, width - 2 * sealMargin);
    let usableHeight = height - sealMargin;

    if (bagTypeId === 'pillow') {
      // Túi Pillow (hàn lưng): Mép 2 bên là nếp gấp tròn (không mất biên), mất 2 đường hàn nhiệt ở 2 đầu
      usableWidth = width;
      usableHeight = Math.max(10, height - 2 * sealMargin);
    } else if (bagTypeId === 'doypack_zipper' || bagTypeId === 'three_side_zipper') {
      // Trừ khoảng hở phía trên zipper (miệng hàn + tear notch)
      const effectiveZipOffset = zipperOffset > 0 ? zipperOffset : 32;
      usableHeight = Math.max(10, height - effectiveZipOffset - sealMargin);
    }

    // 3. Tính toán thể tích hình học tối đa của túi (ml)
    let maxBagVolume = 0;
    let estimatedThickness = 25; // mm
    let filledWidth = width;
    let filledHeight = height;

    if (bagTypeId === 'doypack_zipper') {
      // Túi Doypack có đáy bung oval: Trục lớn ~ usableWidth, trục nhỏ ~ 2 * gusset * 0.85
      const gussetExpansion = Math.max(20, (gusset > 0 ? gusset : 35) * 1.85);
      // Dạng hình nêm / trụ elip thu hẹp về phía miệng zip
      // Thể tích hình học xấp xỉ ~ 0.65 * W_u * G_exp * H_u
      maxBagVolume = (0.65 * usableWidth * gussetExpansion * usableHeight) / 1000;
      
      // Độ phồng đáy thực tế
      estimatedThickness = Math.round(Math.min(gussetExpansion, Math.max(25, (productVolume * 1000) / (0.75 * usableWidth * usableHeight))));
      filledWidth = Math.round(width * 0.95);
      filledHeight = height;
    } else if (bagTypeId === 'pillow') {
      // Túi Gối (Pillow pouch / hàn lưng): Phồng elip tròn đều tự do tối đa
      const maxPillowThick = usableWidth * 0.48;
      maxBagVolume = (0.64 * usableWidth * usableHeight * maxPillowThick) / 1000;
      
      estimatedThickness = Math.round(Math.min(maxPillowThick, Math.max(22, (productVolume * 1000) / (0.62 * usableWidth * usableHeight))));
      filledWidth = Math.round(width - estimatedThickness * 0.32);
      filledHeight = Math.round(height - estimatedThickness * 0.20);
    } else if (bagTypeId === 'three_side_zipper') {
      // Túi 3 biên zipper: Phồng dạng gối (pillow) nhưng bị kẹp ở đường zipper
      const maxPillowThick = usableWidth * 0.38;
      maxBagVolume = (0.52 * usableWidth * usableHeight * maxPillowThick) / 1000;
      
      estimatedThickness = Math.round(Math.min(maxPillowThick, Math.max(20, (productVolume * 1000) / (0.55 * usableWidth * usableHeight))));
      filledWidth = Math.round(width - estimatedThickness * 0.35);
      filledHeight = Math.round(height - estimatedThickness * 0.15);
    } else {
      // Túi 3 biên thông thường: Phồng dạng gối tự do
      const maxPillowThick = usableWidth * 0.42;
      maxBagVolume = (0.58 * usableWidth * usableHeight * maxPillowThick) / 1000;

      estimatedThickness = Math.round(Math.min(maxPillowThick, Math.max(20, (productVolume * 1000) / (0.58 * usableWidth * usableHeight))));
      filledWidth = Math.round(width - estimatedThickness * 0.38);
      filledHeight = Math.round(height - estimatedThickness * 0.18);
    }

    // Làm tròn
    maxBagVolume = Math.round(maxBagVolume);
    const safeVolume = Math.round(maxBagVolume * (1 - APP_CONFIG.TOLERANCE.HEADSPACE_RATIO));
    const fillRatio = Math.round((productVolume / (maxBagVolume || 1)) * 100);

    // 4. Đánh giá mức độ phù hợp của túi
    let status = 'optimal'; // 'too_small' | 'tight' | 'optimal' | 'loose'
    let statusText = 'Lý tưởng (Túi vừa vặn)';
    let statusColor = 'success';
    let recommendation = '';

    if (fillRatio > 100) {
      status = 'too_small';
      statusText = 'Không Đạt (Túi Quá Nhỏ)';
      statusColor = 'danger';
      recommendation = `Sản phẩm chiếm ${fillRatio}% thể tích túi! Không thể hàn kín hoặc dễ bục vỡ. Cần tăng chiều rộng hoặc chiều cao túi thêm ít nhất 20-30mm.`;
    } else if (fillRatio > 85) {
      status = 'tight';
      statusText = 'Cảnh Báo (Túi Rất Đầy)';
      statusColor = 'warning';
      recommendation = `Sản phẩm chiếm ${fillRatio}% thể tích (khoảng trống <15%). Khi đóng tự động dễ dính bột/hạt vào đường hàn, cần kiểm tra thử máy thực tế.`;
    } else if (fillRatio < 50) {
      status = 'loose';
      statusText = 'Túi Rộng (Dư nhiều thể tích)';
      statusColor = 'info';
      recommendation = `Sản phẩm chỉ chiếm ${fillRatio}% dung tích túi. Bạn có thể giảm bớt kích thước túi để tiết kiệm chi phí bao bì.`;
    } else {
      status = 'optimal';
      statusText = 'Hoàn Hảo (Chuẩn Kỹ Thuật)';
      statusColor = 'success';
      recommendation = `Sản phẩm chiếm ${fillRatio}% dung tích, chừa lại ${(100 - fillRatio)}% khoảng trống an toàn để hàn kín, đóng mở zipper và chống sốc.`;
    }

    // 5. Kích thước bao ngoài thực tế khi đóng gói (Bounding Box)
    // Nếu có override từ người dùng thì ưu tiên, nếu không dùng kích thước tính toán
    const finalLength = customFilled?.length ? customFilled.length : filledHeight;
    const finalWidth = customFilled?.width ? customFilled.width : filledWidth;
    const finalThickness = customFilled?.thickness ? customFilled.thickness : estimatedThickness;

    // Tổng trọng lượng 1 túi đóng hoàn chỉnh (Gram & Kg)
    const grossWeightPerBagGram = netWeight + bagTareWeight;
    const grossWeightPerBagKg = grossWeightPerBagGram / 1000;

    return {
      bagTypeId,
      productVolume: Math.round(productVolume),
      maxBagVolume,
      safeVolume,
      fillRatio,
      status,
      statusText,
      statusColor,
      recommendation,
      estimatedFilled: {
        length: filledHeight,
        width: filledWidth,
        thickness: estimatedThickness
      },
      actualFilled: {
        length: finalLength,
        width: finalWidth,
        thickness: finalThickness
      },
      weights: {
        netWeightPerBag: netWeight,
        tareWeightPerBag: bagTareWeight,
        grossWeightPerBagGram,
        grossWeightPerBagKg
      }
    };
  },

  /**
   * Đề xuất kích thước túi tự động dựa trên khối lượng và loại túi
   */
  suggestBagSize(netWeight, density, bagTypeId) {
    const volume = (netWeight / (density || 0.5)) * 1.22; // 22% headroom
    let suggested = { width: 160, height: 240, gusset: 0 };

    if (bagTypeId === 'doypack_zipper') {
      if (volume <= 350) {
        suggested = { width: 140, height: 200, gusset: 35 };
      } else if (volume <= 700) {
        suggested = { width: 160, height: 240, gusset: 40 };
      } else if (volume <= 1300) {
        suggested = { width: 180, height: 280, gusset: 45 };
      } else if (volume <= 2200) {
        suggested = { width: 220, height: 320, gusset: 55 };
      } else {
        suggested = { width: 260, height: 360, gusset: 65 };
      }
    } else {
      if (volume <= 350) {
        suggested = { width: 130, height: 200, gusset: 0 };
      } else if (volume <= 700) {
        suggested = { width: 150, height: 240, gusset: 0 };
      } else if (volume <= 1300) {
        suggested = { width: 180, height: 290, gusset: 0 };
      } else if (volume <= 2200) {
        suggested = { width: 220, height: 340, gusset: 0 };
      } else {
        suggested = { width: 250, height: 390, gusset: 0 };
      }
    }

    return suggested;
  }
};

window.BagCalculator = BagCalculator;

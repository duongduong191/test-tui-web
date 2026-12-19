/**
 * PALLETOPTIMIZER.JS - Động cơ tối ưu hóa xếp thùng trên Pallet (1200x1000 & 800x1000)
 * Hỗ trợ đa dạng thuật toán: Cột thẳng, So le, Cối xay gió (Pinwheel), Phân khối (Split-block)
 * Tạo tầng chẵn/lẻ so le khóa kiện (Interlocking) chống đổ sập.
 */

const PalletOptimizer = {
  /**
   * Tính toán và tối ưu hóa cách xếp thùng lên pallet
   * @param {Object} cartonSpec - Kết quả từ CartonOptimizer (chứa outerLength, outerWidth, outerHeight, grossWeightTotalKg, actualBags...)
   * @param {string} palletTypeId - 'pallet_1200_1000' | 'pallet_800_1000'
   * @param {Object} constraints - { maxHeight, maxWeight, maxOverhang }
   * @returns {Object} Danh sách tất cả các phương án xếp và phương án tối ưu nhất
   */
  optimizePallet(cartonSpec, palletTypeId, constraints = {}) {
    let palletConfig;
    if (palletTypeId === 'pallet_custom' && constraints.customPallet) {
      const cp = constraints.customPallet;
      const customL = Math.max(300, Math.min(3000, Number(cp.length) || 1100));
      const customW = Math.max(300, Math.min(3000, Number(cp.width) || 1100));
      const customBaseH = Math.max(50, Math.min(400, Number(cp.baseHeight) || 150));
      const customWeight = Math.max(1, Math.min(150, Number(cp.palletWeight) || 20));
      palletConfig = {
        id: 'pallet_custom',
        name: `Pallet Tùy Chỉnh (${customL} x ${customW} mm)`,
        shortName: `${customL}x${customW} (Tùy chỉnh)`,
        length: customL,
        width: customW,
        baseHeight: customBaseH,
        palletWeight: customWeight,
        maxHeightDefault: 1650,
        maxWeightDefault: 1000
      };
    } else {
      palletConfig = APP_CONFIG.PALLET_TYPES[palletTypeId.toUpperCase()] || APP_CONFIG.PALLET_TYPES.PALLET_1200_1000;
    }
    const pL = palletConfig.length;
    const pW = palletConfig.width;
    const baseH = palletConfig.baseHeight;
    const pWeight = palletConfig.palletWeight;

    const cL = cartonSpec.carton.outerLength;
    const cW = cartonSpec.carton.outerWidth;
    const cH = cartonSpec.carton.outerHeight;
    const cWeight = cartonSpec.weights.grossWeightTotalKg;
    const bagsPerCarton = cartonSpec.actualBags;

    const maxHeight = constraints.maxHeight || palletConfig.maxHeightDefault;
    const maxWeight = constraints.maxWeight || palletConfig.maxWeightDefault;
    const maxOverhang = constraints.maxOverhang || APP_CONFIG.TOLERANCE.MAX_PALLET_OVERHANG;

    const effPL = pL + 2 * maxOverhang;
    const effPW = pW + 2 * maxOverhang;

    // Sinh các mô hình layout mặt sàn (2D Floor Patterns)
    const rawPatterns = this.generateLayerPatterns(effPL, effPW, cL, cW);

    // Xử lý từng pattern: căn giữa, sinh tầng chẵn so le, tính số lớp và tải trọng
    const evaluatedPatterns = rawPatterns.map((pat, idx) => {
      // 1. Căn giữa các thùng trên mặt sàn pallet
      const centeredBoxes = this.centerBoxesOnPallet(pat.boxes, pL, pW);

      // 2. Sinh tầng chẵn (Lớp 2) bằng cách xoay 180 độ hoặc lật để tạo khóa kiện (Interlocking)
      const tier2Boxes = this.generateInterlockingTier(centeredBoxes, pL, pW);

      // 3. Số thùng mỗi lớp
      const boxesPerTier = centeredBoxes.length;

      // 4. Số lớp tối đa theo chiều cao
      const maxTiersByHeight = Math.floor((maxHeight - baseH) / cH);

      // 5. Số lớp tối đa theo tải trọng
      const maxCargoWeight = maxWeight - pWeight;
      const weightPerTier = boxesPerTier * cWeight;
      const maxTiersByWeight = weightPerTier > 0 ? Math.floor(maxCargoWeight / weightPerTier) : 0;

      // Số lớp thực tế có thể xếp
      const tiers = Math.max(1, Math.min(maxTiersByHeight, maxTiersByWeight));

      // Tổng số thùng trên pallet
      const totalCartons = boxesPerTier * tiers;
      const totalBags = totalCartons * bagsPerCarton;

      // Tổng chiều cao (bao gồm đế pallet)
      const totalHeight = baseH + tiers * cH;

      // Tổng khối lượng (gồm đế pallet)
      const cargoWeight = parseFloat((totalCartons * cWeight).toFixed(1));
      const totalGrossWeight = parseFloat((pWeight + cargoWeight).toFixed(1));

      // Tỷ lệ lấp đầy diện tích sàn (%)
      const tierAreaUsed = boxesPerTier * cL * cW;
      const palletArea = pL * pW;
      const areaUtilization = Math.round((tierAreaUsed / palletArea) * 100);

      // Tỷ lệ lấp đầy thể tích khối (%)
      const cargoVolume = totalCartons * (cL * cW * cH);
      const stackVolume = pL * pW * (tiers * cH);
      const volumeUtilization = Math.round((cargoVolume / stackVolume) * 100);

      // Đánh giá giới hạn
      const limitReason = maxTiersByHeight <= maxTiersByWeight ? 'Giới hạn bởi Chiều Cao' : 'Giới hạn bởi Tải Trọng';

      return {
        id: `pat_${idx + 1}`,
        name: pat.name,
        type: pat.type,
        stabilityScore: pat.stabilityScore,
        boxesPerTier,
        tiers,
        totalCartons,
        totalBags,
        totalHeight,
        baseHeight: baseH,
        totalGrossWeight,
        cargoWeight,
        palletWeight: pWeight,
        areaUtilization,
        volumeUtilization,
        maxTiersByHeight,
        maxTiersByWeight,
        limitReason,
        tier1Boxes: centeredBoxes,
        tier2Boxes: tier2Boxes,
        palletConfig: {
          id: palletTypeId,
          name: palletConfig.name,
          shortName: palletConfig.shortName,
          length: pL,
          width: pW,
          baseHeight: baseH,
          palletWeight: pWeight,
          maxHeight,
          maxWeight
        },
        cartonDimensions: { length: cL, width: cW, height: cH, weight: cWeight }
      };
    });

    // Lọc các pattern hợp lệ (> 0 thùng)
    const validPatterns = evaluatedPatterns.filter(p => p.boxesPerTier > 0 && p.tiers > 0);

    // Sắp xếp tìm phương án Tối Ưu Nhất (Best Fit):
    // 1. Số lượng thùng nhiều nhất
    // 2. Độ phủ diện tích sàn cao nhất
    // 3. Tính ổn định kết cấu cao nhất (Interlocking/Pinwheel tốt hơn Column đơn thuần)
    validPatterns.sort((a, b) => {
      if (b.totalCartons !== a.totalCartons) {
        return b.totalCartons - a.totalCartons;
      }
      if (b.areaUtilization !== a.areaUtilization) {
        return b.areaUtilization - a.areaUtilization;
      }
      return b.stabilityScore - a.stabilityScore;
    });

    // Gán cờ isOptimal cho phương án đầu bảng
    if (validPatterns.length > 0) {
      validPatterns[0].isOptimal = true;
    }

    return {
      bestPattern: validPatterns.length > 0 ? validPatterns[0] : null,
      allPatterns: validPatterns,
      palletConfig,
      constraints: { maxHeight, maxWeight, maxOverhang }
    };
  },

  /**
   * Sinh các dạng pattern 2D cho 1 tầng pallet
   */
  generateLayerPatterns(pL, pW, cL, cW) {
    const patterns = [];

    // --- PATTERN 1: Xếp Cột Thuận (Lengthwise Column) ---
    const nx1 = Math.floor(pL / cL);
    const ny1 = Math.floor(pW / cW);
    if (nx1 > 0 && ny1 > 0) {
      const boxes1 = [];
      for (let x = 0; x < nx1; x++) {
        for (let y = 0; y < ny1; y++) {
          boxes1.push({
            x: x * cL,
            y: y * cW,
            w: cL,
            h: cW,
            rotated: false
          });
        }
      }
      patterns.push({
        name: `Cột Xếp Thuận (${nx1} x ${ny1} = ${boxes1.length} thùng/lớp)`,
        type: 'column',
        stabilityScore: 70,
        boxes: boxes1
      });
    }

    // --- PATTERN 2: Xếp Cột Xoay 90° (Widthwise Column) ---
    const nx2 = Math.floor(pL / cW);
    const ny2 = Math.floor(pW / cL);
    if (nx2 > 0 && ny2 > 0) {
      const boxes2 = [];
      for (let x = 0; x < nx2; x++) {
        for (let y = 0; y < ny2; y++) {
          boxes2.push({
            x: x * cW,
            y: y * cL,
            w: cW,
            h: cL,
            rotated: true
          });
        }
      }
      patterns.push({
        name: `Cột Xoay Ngang (${nx2} x ${ny2} = ${boxes2.length} thùng/lớp)`,
        type: 'column_rotated',
        stabilityScore: 70,
        boxes: boxes2
      });
    }

    // --- PATTERN 3: Phân Khối Dọc (Split Block - X) ---
    // Khối 1 xếp thùng thuận, khối 2 phần chiều dài còn lại xếp thùng xoay 90°
    for (let k = 1; k < nx1; k++) {
      const lenUsed1 = k * cL;
      const remLen = pL - lenUsed1;
      const k2 = Math.floor(remLen / cW);
      const nyRot = Math.floor(pW / cL);

      if (k2 > 0 && nyRot > 0) {
        const boxes3 = [];
        // Vùng 1
        for (let x = 0; x < k; x++) {
          for (let y = 0; y < ny1; y++) {
            boxes3.push({ x: x * cL, y: y * cW, w: cL, h: cW, rotated: false });
          }
        }
        // Vùng 2 (xoay 90)
        for (let x = 0; x < k2; x++) {
          for (let y = 0; y < nyRot; y++) {
            boxes3.push({ x: lenUsed1 + x * cW, y: y * cL, w: cW, h: cL, rotated: true });
          }
        }
        if (boxes3.length > 0) {
          patterns.push({
            name: `Phân Khối Dọc So Le (${k} cột đứng + ${k2} cột xoay = ${boxes3.length} thùng)`,
            type: 'split_x',
            stabilityScore: 92,
            boxes: boxes3
          });
        }
      }
    }

    // --- PATTERN 4: Phân Khối Ngang (Split Block - Y) ---
    // Khối 1 xếp thùng thuận, khối 2 theo chiều rộng còn lại xếp thùng xoay
    for (let m = 1; m < ny1; m++) {
      const widUsed1 = m * cW;
      const remWid = pW - widUsed1;
      const m2 = Math.floor(remWid / cL);
      const nxRot = Math.floor(pL / cW);

      if (m2 > 0 && nxRot > 0) {
        const boxes4 = [];
        // Vùng 1
        for (let x = 0; x < nx1; x++) {
          for (let y = 0; y < m; y++) {
            boxes4.push({ x: x * cL, y: y * cW, w: cL, h: cW, rotated: false });
          }
        }
        // Vùng 2
        for (let x = 0; x < nxRot; x++) {
          for (let y = 0; y < m2; y++) {
            boxes4.push({ x: x * cW, y: widUsed1 + y * cL, w: cW, h: cL, rotated: true });
          }
        }
        if (boxes4.length > 0) {
          patterns.push({
            name: `Phân Khối Ngang So Le (${m} hàng đứng + ${m2} hàng xoay = ${boxes4.length} thùng)`,
            type: 'split_y',
            stabilityScore: 92,
            boxes: boxes4
          });
        }
      }
    }

    // --- PATTERN 5: Xếp Vòng Cối Xay Gió (Pinwheel Pattern) ---
    // 4 góc xoay vòng tạo khối liên kết siêu chắc
    const pinwheelBoxes = this.tryGeneratePinwheel(pL, pW, cL, cW);
    if (pinwheelBoxes && pinwheelBoxes.length > 0) {
      patterns.push({
        name: `Cối Xay Gió Liên Kết (Pinwheel = ${pinwheelBoxes.length} thùng/lớp)`,
        type: 'pinwheel',
        stabilityScore: 98,
        boxes: pinwheelBoxes
      });
    }

    // Lọc trùng lặp layout (loại các pattern có số lượng và toạ độ giống nhau)
    const uniquePatterns = [];
    const seenSignatures = new Set();

    patterns.forEach(p => {
      const sig = `${p.boxes.length}_${p.boxes.map(b => `${b.w}x${b.h}`).join(',')}`;
      if (!seenSignatures.has(sig)) {
        seenSignatures.add(sig);
        uniquePatterns.push(p);
      }
    });

    return uniquePatterns;
  },

  /**
   * Thử nghiệm layout cối xay gió (Pinwheel)
   */
  tryGeneratePinwheel(pL, pW, cL, cW) {
    // Pinwheel khả thi khi kích thước cho phép xoay 4 khối xung quanh
    // Kiểm tra nhanh: Cần cL + cW <= pL và cL + cW <= pW
    if (cL + cW > pL || cL + cW > pW) return null;

    const boxes = [];
    // Khối trên: Đặt dọc
    const topCount = Math.floor((pL - cW) / cL);
    // Khối phải: Đặt ngang
    const rightCount = Math.floor((pW - cL) / cW);
    // Khối dưới
    const bottomCount = Math.floor((pL - cW) / cL);
    // Khối trái
    const leftCount = Math.floor((pW - cL) / cW);

    if (topCount <= 0 || rightCount <= 0) return null;

    // Top
    for (let i = 0; i < topCount; i++) {
      boxes.push({ x: i * cL, y: pW - cW, w: cL, h: cW, rotated: false });
    }
    // Right
    for (let i = 0; i < rightCount; i++) {
      boxes.push({ x: pL - cW, y: pW - cW - (i + 1) * cL, w: cW, h: cL, rotated: true });
    }
    // Bottom
    for (let i = 0; i < bottomCount; i++) {
      boxes.push({ x: pL - (i + 1) * cL, y: 0, w: cL, h: cW, rotated: false });
    }
    // Left
    for (let i = 0; i < leftCount; i++) {
      boxes.push({ x: 0, y: (i + 1) * cL - cL, w: cW, h: cL, rotated: true });
    }

    // Tâm còn trống: Thử nhét thêm thùng vào vùng tâm
    const centerMinX = cW;
    const centerMaxX = pL - cW;
    const centerMinY = cL;
    const centerMaxY = pW - cW;
    const centerW = centerMaxX - centerMinX;
    const centerH = centerMaxY - centerMinY;

    if (centerW >= cL && centerH >= cW) {
      const cNx = Math.floor(centerW / cL);
      const cNy = Math.floor(centerH / cW);
      for (let cx = 0; cx < cNx; cx++) {
        for (let cy = 0; cy < cNy; cy++) {
          boxes.push({
            x: centerMinX + cx * cL,
            y: centerMinY + cy * cW,
            w: cL,
            h: cW,
            rotated: false
          });
        }
      }
    } else if (centerW >= cW && centerH >= cL) {
      const cNx = Math.floor(centerW / cW);
      const cNy = Math.floor(centerH / cL);
      for (let cx = 0; cx < cNx; cx++) {
        for (let cy = 0; cy < cNy; cy++) {
          boxes.push({
            x: centerMinX + cx * cW,
            y: centerMinY + cy * cL,
            w: cW,
            h: cL,
            rotated: true
          });
        }
      }
    }

    return boxes;
  },

  /**
   * Căn giữa các thùng trên mặt phẳng pallet để chia đều khoảng hở lề
   */
  centerBoxesOnPallet(boxes, pL, pW) {
    if (!boxes || boxes.length === 0) return [];

    let minX = Infinity, maxX = -Infinity;
    let minY = Infinity, maxY = -Infinity;

    boxes.forEach(b => {
      minX = Math.min(minX, b.x);
      maxX = Math.max(maxX, b.x + b.w);
      minY = Math.min(minY, b.y);
      maxY = Math.max(maxY, b.y + b.h);
    });

    const blockWidth = maxX - minX;
    const blockHeight = maxY - minY;

    const offsetX = Math.max(0, Math.round((pL - blockWidth) / 2));
    const offsetY = Math.max(0, Math.round((pW - blockHeight) / 2));

    return boxes.map(b => ({
      x: b.x - minX + offsetX,
      y: b.y - minY + offsetY,
      w: b.w,
      h: b.h,
      rotated: b.rotated
    }));
  },

  /**
   * Sinh lớp 2 so le (Interlocking Tier) bằng cách xoay 180° quanh tâm Pallet
   * Giúp khoá mối nối giữa các tầng, pallet cực kỳ vững chắc khi nâng hạ và vận chuyển!
   */
  generateInterlockingTier(tier1Boxes, pL, pW) {
    return tier1Boxes.map(b => {
      // Xoay 180 độ: x' = pL - (b.x + b.w), y' = pW - (b.y + b.h)
      return {
        x: pL - (b.x + b.w),
        y: pW - (b.y + b.h),
        w: b.w,
        h: b.h,
        rotated: b.rotated
      };
    });
  }
};

window.PalletOptimizer = PalletOptimizer;

/**
 * CARTONOPTIMIZER.JS - Động cơ thử nghiệm đóng thùng và tạo bảng Spec thùng carton
 */

const CartonOptimizer = {
  /**
   * Thử đóng số lượng túi vào 1 thùng cụ thể
   * @param {Object} bagResult - Kết quả từ BagCalculator
   * @param {Object} carton - Thông tin thùng carton {innerLength, innerWidth, innerHeight, outerLength, outerWidth, outerHeight, tareWeight, maxWeight}
   * @param {number} targetBags - Số lượng túi cần đóng trong 1 thùng (ví dụ 20, 24, 30...)
   * @param {string} preference - 'all' | 'upright' (xếp đứng trưng bày) | 'flat' (xếp nằm)
   * @returns {Object} Chi tiết phương án đóng gói tốt nhất trong thùng này
   */
  testCartonFit(bagResult, carton, targetBags, preference = 'all') {
    const { length: bL, width: bW, thickness: bT } = bagResult.actualFilled;
    const { grossWeightPerBagKg, netWeightPerBag } = bagResult.weights;
    const { innerLength: cL, innerWidth: cW, innerHeight: cH } = carton;

    // 6 hướng đặt túi trong không gian thùng:
    let orientations = [
      {
        id: 'upright_length',
        name: 'Xếp Đứng Dọc (Trưng Bày)',
        description: 'Túi đứng thẳng, mặt túi hướng theo chiều dài thùng (mở nắp thấy ngay nhãn)',
        type: 'upright',
        dx: bW, dy: bT, dz: bL,
        recommendedFor: ['doypack_zipper']
      },
      {
        id: 'upright_width',
        name: 'Xếp Đứng Ngang (Trưng Bày Xoay)',
        description: 'Túi đứng thẳng, mặt túi hướng theo chiều rộng thùng',
        type: 'upright',
        dx: bT, dy: bW, dz: bL,
        recommendedFor: ['doypack_zipper']
      },
      {
        id: 'flat_length',
        name: 'Xếp Nằm Dọc (Nằm Phẳng)',
        description: 'Túi nằm bẹp, chiều dài túi theo chiều dài thùng',
        type: 'flat',
        dx: bL, dy: bW, dz: bT,
        recommendedFor: ['three_side_seal', 'three_side_zipper']
      },
      {
        id: 'flat_width',
        name: 'Xếp Nằm Ngang (Nằm Phẳng Xoay)',
        description: 'Túi nằm bẹp, chiều dài túi theo chiều rộng thùng',
        type: 'flat',
        dx: bW, dy: bL, dz: bT,
        recommendedFor: ['three_side_seal', 'three_side_zipper']
      },
      {
        id: 'side_length',
        name: 'Xếp Nghiêng Cạnh Dọc (Side Edge)',
        description: 'Túi đặt nghiêng/đứng trên cạnh bên, dọc theo thùng',
        type: 'side',
        dx: bL, dy: bT, dz: bW,
        recommendedFor: []
      },
      {
        id: 'side_width',
        name: 'Xếp Nghiêng Cạnh Ngang (Side Edge Rotated)',
        description: 'Túi đặt nghiêng/đứng trên cạnh bên, ngang thùng',
        type: 'side',
        dx: bT, dy: bL, dz: bW,
        recommendedFor: []
      }
    ];

    // Lọc theo yêu cầu Xếp Đứng Trưng Bày vs Xếp Nằm Túi
    if (preference === 'upright') {
      orientations = orientations.filter(o => o.type === 'upright');
    } else if (preference === 'flat') {
      orientations = orientations.filter(o => o.type === 'flat');
    }

    let bestSolution = null;
    const validSolutions = [];

    // Duyệt qua từng hướng đặt túi
    orientations.forEach(ori => {
      const maxNx = Math.floor(cL / ori.dx);
      const maxNy = Math.floor(cW / ori.dy);
      const maxNz = Math.floor(cH / ori.dz);
      const maxPossibleBags = maxNx * maxNy * maxNz;

      if (maxPossibleBags <= 0) return;

      // Tìm các tổ hợp (nx, ny, nz) sao cho tổng túi đạt đúng targetBags
      // và nx <= maxNx, ny <= maxNy, nz <= maxNz
      const matchingCombos = [];

      for (let nx = 1; nx <= maxNx; nx++) {
        for (let ny = 1; ny <= maxNy; ny++) {
          for (let nz = 1; nz <= maxNz; nz++) {
            const count = nx * ny * nz;
            if (count === targetBags) {
              const packL = nx * ori.dx;
              const packW = ny * ori.dy;
              const packH = nz * ori.dz;
              const gapL = cL - packL;
              const gapW = cW - packW;
              const gapH = cH - packH;

              // Tính toán điểm số chất lượng đóng gói
              // Gap lý tưởng từ 5mm đến 20mm
              let penalty = 0;
              if (gapL < 0 || gapW < 0 || gapH < 0) penalty += 10000;
              penalty += Math.abs(gapL - 10) + Math.abs(gapW - 10) + Math.abs(gapH - 10);
              
              // Điểm cộng nếu là hướng khuyến nghị cho loại túi
              if (ori.recommendedFor.includes(bagResult.bagTypeId)) {
                penalty -= 25;
              }

              matchingCombos.push({
                nx, ny, nz,
                count,
                packL, packW, packH,
                gapL, gapW, gapH,
                penalty,
                orientation: ori
              });
            }
          }
        }
      }

      // Sắp xếp các combo tìm ra combo khít và đẹp nhất
      if (matchingCombos.length > 0) {
        matchingCombos.sort((a, b) => a.penalty - b.penalty);
        validSolutions.push(matchingCombos[0]);
      }
    });

    // Tính thể tích phủ bì thùng (CBM)
    const cbm = (carton.outerLength * carton.outerWidth * carton.outerHeight) / 1000000000;
    
    // Nếu tìm thấy ít nhất 1 cách xếp vừa đủ targetBags
    if (validSolutions.length > 0) {
      validSolutions.sort((a, b) => a.penalty - b.penalty);
      const chosen = validSolutions[0];

      const netWeightTotalKg = (targetBags * netWeightPerBag) / 1000;
      const grossWeightTotalKg = (targetBags * grossWeightPerBagKg) + carton.tareWeight;
      const isWeightOverload = grossWeightTotalKg > carton.maxWeight;

      // Đánh giá khoảng hở
      const minGap = Math.min(chosen.gapL, chosen.gapW, chosen.gapH);
      const maxGap = Math.max(chosen.gapL, chosen.gapW, chosen.gapH);

      let fitStatus = 'optimal';
      let fitBadge = 'Vừa Khít Hoàn Hảo';
      let fitColor = 'success';
      let advice = 'Quy cách đóng thùng chuẩn xác, khe hở êm vừa vặn để thao tác xếp hàng và dán băng keo.';

      if (isWeightOverload) {
        fitStatus = 'overweight';
        fitBadge = 'Vượt Tải Trọng Thùng';
        fitColor = 'danger';
        advice = `Tổng trọng lượng ${grossWeightTotalKg.toFixed(1)}kg vượt quá tải trọng chịu lực của thùng (${carton.maxWeight}kg). Nên chọn thùng dày hơn hoặc giảm số túi/thùng.`;
      } else if (maxGap > APP_CONFIG.TOLERANCE.MAX_CARTON_CLEARANCE) {
        fitStatus = 'loose';
        fitBadge = 'Vừa Nhưng Rộng';
        fitColor = 'warning';
        advice = `Thùng còn dư khoảng trống lớn (dài: ${chosen.gapL}mm, rộng: ${chosen.gapW}mm, cao: ${chosen.gapH}mm). Khuyến nghị chèn thêm túi khí/xốp hoặc chọn thùng size nhỏ hơn để tránh móp thùng khi xếp chồng.`;
      } else if (minGap < APP_CONFIG.TOLERANCE.MIN_CARTON_CLEARANCE) {
        fitStatus = 'tight';
        fitBadge = 'Rất Chật';
        fitColor = 'warning';
        advice = `Khe hở chỉ còn ${minGap}mm, thùng đóng khá cấn. Cần đảm bảo công nhân miết phẳng túi khi đóng.`;
      }

      // Thể tích chiếm dụng (%)
      const packVolume = chosen.packL * chosen.packW * chosen.packH;
      const innerVolume = cL * cW * cH;
      const fillVolumeRate = Math.round((packVolume / innerVolume) * 100);

      bestSolution = {
        carton,
        isFit: true,
        fitStatus,
        fitBadge,
        fitColor,
        advice,
        targetBags,
        actualBags: targetBags,
        nx: chosen.nx,
        ny: chosen.ny,
        nz: chosen.nz,
        packDimensions: { length: chosen.packL, width: chosen.packW, height: chosen.packH },
        clearance: { gapL: chosen.gapL, gapW: chosen.gapW, gapH: chosen.gapH },
        orientation: chosen.orientation,
        weights: {
          netWeightTotalKg: parseFloat(netWeightTotalKg.toFixed(2)),
          cartonTareKg: carton.tareWeight,
          grossWeightTotalKg: parseFloat(grossWeightTotalKg.toFixed(2)),
          isOverload: isWeightOverload
        },
        cbm: parseFloat(cbm.toFixed(4)),
        fillVolumeRate,
        allCombosCount: validSolutions.length
      };
    } else {
      // Không vừa đủ số túi targetBags
      // Tính xem tối đa thùng này đóng được bao nhiêu túi
      let maxPossibleEver = 0;
      let maxOri = orientations[0];
      let bestDims = { nx: 0, ny: 0, nz: 0 };

      orientations.forEach(ori => {
        const nx = Math.floor(cL / ori.dx);
        const ny = Math.floor(cW / ori.dy);
        const nz = Math.floor(cH / ori.dz);
        const total = nx * ny * nz;
        if (total > maxPossibleEver) {
          maxPossibleEver = total;
          maxOri = ori;
          bestDims = { nx, ny, nz };
        }
      });

      bestSolution = {
        carton,
        isFit: false,
        fitStatus: 'not_fit',
        fitBadge: 'Không Vừa (Thiếu Thể Tích)',
        fitColor: 'danger',
        advice: `Thùng này chỉ chứa tối đa ${maxPossibleEver} túi (theo cách ${maxOri.name}: ${bestDims.nx}x${bestDims.ny}x${bestDims.nz}), không đủ đóng ${targetBags} túi yêu cầu. Hãy chọn thùng lớn hơn hoặc giảm số túi/thùng.`,
        targetBags,
        maxPossibleBags: maxPossibleEver,
        weights: {
          netWeightTotalKg: parseFloat(((targetBags * netWeightPerBag) / 1000).toFixed(2)),
          cartonTareKg: carton.tareWeight,
          grossWeightTotalKg: parseFloat(((targetBags * grossWeightPerBagKg) + carton.tareWeight).toFixed(2)),
          isOverload: false
        },
        cbm: parseFloat(cbm.toFixed(4)),
        fillVolumeRate: 0
      };
    }

    return bestSolution;
  },

  /**
   * Tự động quét toàn bộ danh sách thùng có sẵn để tìm ra thùng tối ưu nhất
   * @param {Object} bagResult
   * @param {Array} cartonList
   * @param {number} targetBags
   * @param {string} preference - 'all' | 'upright' | 'flat'
   * @returns {Array} Danh sách kết quả xếp hạng từ tối ưu nhất đến không vừa
   */
  findOptimalCartonFromList(bagResult, cartonList, targetBags, preference = 'all') {
    const results = cartonList.map(carton => this.testCartonFit(bagResult, carton, targetBags, preference));

    // Phân loại: Thùng vừa vs Thùng không vừa
    const fitList = results.filter(r => r.isFit && !r.weights.isOverload);
    const nonFitList = results.filter(r => !r.isFit || r.weights.isOverload);

    // Sắp xếp danh sách thùng vừa theo tiêu chí:
    fitList.sort((a, b) => {
      const statusWeight = { optimal: 100, loose: 70, tight: 50 };
      const scoreA = (statusWeight[a.fitStatus] || 0) + a.fillVolumeRate;
      const scoreB = (statusWeight[b.fitStatus] || 0) + b.fillVolumeRate;
      return scoreB - scoreA;
    });

    return {
      bestCartonResult: fitList.length > 0 ? fitList[0] : (results[0] || null),
      allResults: [...fitList, ...nonFitList],
      hasFitOption: fitList.length > 0
    };
  },

  /**
   * Tự động tính toán kích thước thùng carton vừa khít lý tưởng cho số túi yêu cầu
   * @param {Object} bagResult
   * @param {number} targetBags
   * @param {number} boardThickness - Độ dày thành thùng phủ bì (mm, mặc định 15mm cho sóng 5 lớp BC)
   * @param {string} preference - 'all' | 'upright' | 'flat'
   */
  suggestCartonDimensions(bagResult, targetBags, boardThickness = 15, preference = 'all') {
    const { length: bL, width: bW, thickness: bT } = bagResult.actualFilled;
    
    // Tìm các tổ hợp phân tích số targetBags = nx * ny * nz
    const factors = [];
    for (let nx = 1; nx <= targetBags; nx++) {
      if (targetBags % nx === 0) {
        const rem = targetBags / nx;
        for (let ny = 1; ny <= rem; ny++) {
          if (rem % ny === 0) {
            const nz = rem / ny;
            factors.push({ nx, ny, nz });
          }
        }
      }
    }

    // Các hướng đặt túi khả thi
    let orientations = [
      { id: 'upright', type: 'upright', dx: bW, dy: bT, dz: bL, name: 'Xếp Đứng Trưng Bày' },
      { id: 'flat', type: 'flat', dx: bL, dy: bW, dz: bT, name: 'Xếp Nằm Phẳng' },
      { id: 'side', type: 'side', dx: bL, dy: bT, dz: bW, name: 'Xếp Nghiêng Cạnh' }
    ];

    if (preference === 'upright') {
      orientations = orientations.filter(o => o.type === 'upright');
    } else if (preference === 'flat') {
      orientations = orientations.filter(o => o.type === 'flat');
    }

    let bestOption = null;
    let minAspectDiff = Infinity;

    factors.forEach(f => {
      orientations.forEach(ori => {
        const innerL = f.nx * ori.dx + 12; // +12mm khe hở kỹ thuật chuẩn
        const innerW = f.ny * ori.dy + 12;
        const innerH = f.nz * ori.dz + 12;

        if (innerL >= innerW && innerH >= 100 && innerH <= 500) {
          const ratio = innerL / innerW;
          const diff = Math.abs(ratio - 1.35) + Math.abs(innerW / innerH - 1.1);
          if (diff < minAspectDiff) {
            minAspectDiff = diff;
            bestOption = {
              innerLength: Math.round(innerL),
              innerWidth: Math.round(innerW),
              innerHeight: Math.round(innerH),
              outerLength: Math.round(innerL + boardThickness),
              outerWidth: Math.round(innerW + boardThickness),
              outerHeight: Math.round(innerH + boardThickness),
              nx: f.nx,
              ny: f.ny,
              nz: f.nz,
              orientation: ori
            };
          }
        }
      });
    });

    if (!bestOption && factors.length > 0) {
      const f = factors[0];
      const innerL = f.nx * bW + 12;
      const innerW = f.ny * bT + 12;
      const innerH = f.nz * bL + 12;
      bestOption = {
        innerLength: Math.round(innerL),
        innerWidth: Math.round(innerW),
        innerHeight: Math.round(innerH),
        outerLength: Math.round(innerL + boardThickness),
        outerWidth: Math.round(innerW + boardThickness),
        outerHeight: Math.round(innerH + boardThickness),
        nx: f.nx, ny: f.ny, nz: f.nz,
        orientation: orientations[0]
      };
    }

    return bestOption;
  },

  /**
   * Tạo Spec đóng gói thùng chi tiết hoàn chỉnh
   */
  generateCartonSpec(cartonResult, bagResult, orderInfo = {}) {
    if (!cartonResult || !cartonResult.isFit) return null;

    const code = orderInfo.orderCode || `SPEC-${Date.now().toString().slice(-6)}`;
    const now = new Date().toLocaleDateString('vi-VN');

    return {
      specCode: code,
      createdAt: now,
      orderName: orderInfo.orderName || 'Đơn hàng mới',
      bagInfo: {
        typeText: APP_CONFIG.BAG_TYPES[bagResult.bagTypeId.toUpperCase()]?.name || bagResult.bagTypeId,
        netWeightPerBag: bagResult.weights.netWeightPerBag,
        grossWeightPerBag: bagResult.weights.grossWeightPerBagGram,
        filledDimensions: `${bagResult.actualFilled.length} x ${bagResult.actualFilled.width} x ${bagResult.actualFilled.thickness} mm`
      },
      cartonInfo: {
        cartonName: cartonResult.carton.name,
        cartonId: cartonResult.carton.id,
        boardType: cartonResult.carton.boardType,
        innerDimensions: `${cartonResult.carton.innerLength} x ${cartonResult.carton.innerWidth} x ${cartonResult.carton.innerHeight} mm`,
        outerDimensions: `${cartonResult.carton.outerLength} x ${cartonResult.carton.outerWidth} x ${cartonResult.carton.outerHeight} mm`,
        cbm: cartonResult.cbm,
        tareWeight: cartonResult.carton.tareWeight
      },
      packingRule: {
        totalBagsPerCarton: cartonResult.actualBags,
        matrix: `${cartonResult.nx} (dài) x ${cartonResult.ny} (rộng) x ${cartonResult.nz} (lớp)`,
        orientationName: cartonResult.orientation.name,
        clearance: `Dài: +${cartonResult.clearance.gapL}mm, Rộng: +${cartonResult.clearance.gapW}mm, Cao: +${cartonResult.clearance.gapH}mm`,
        fillVolumeRate: `${cartonResult.fillVolumeRate}%`
      },
      weights: {
        netWeightKg: cartonResult.weights.netWeightTotalKg,
        grossWeightKg: cartonResult.weights.grossWeightTotalKg
      }
    };
  }
};

window.CartonOptimizer = CartonOptimizer;

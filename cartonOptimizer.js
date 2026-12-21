/**
 * CARTONOPTIMIZER.JS - Động cơ thử nghiệm đóng thùng và tạo bảng Spec thùng carton
 */

const CartonOptimizer = {
  /**
   * Tính chiều cao headspace tối đa có thể nén/gập (mm) dựa trên tỷ lệ lấp đầy thực tế của túi
   * (Ví dụ túi cao 360mm chỉ chứa ~55% hàng thì phần miệng rỗng phía trên có thể gập gọn tới ~150mm)
   */
  computeMaxHeadspaceCompress(bagResult) {
    const bL = (bagResult && bagResult.actualFilled && bagResult.actualFilled.length) ? bagResult.actualFilled.length : 240;
    const fillRatio = (bagResult && typeof bagResult.fillRatio === 'number') ? bagResult.fillRatio : 75;
    const freeRatio = Math.max(0, 1 - Math.min(0.95, fillRatio / 100));
    const hasZip = bagResult && (bagResult.bagTypeId === 'doypack_zipper' || bagResult.bagTypeId === 'three_side_zipper');
    const topZone = hasZip ? 32 : 14;
    const rawFreeMm = Math.round(Math.max(0, (bL - topZone) * freeRatio) + topZone * 0.75);
    // Tối thiểu cho phép gập miệng 40mm nếu túi còn độ rỗng, tối đa 55% chiều cao túi để không nén vào hàng
    const maxAllowed = Math.round(bL * 0.55);
    return Math.max(10, Math.min(maxAllowed, Math.max(40, rawFreeMm)));
  },

  /**
   * Tính độ ép hông chiều rộng tối đa của túi màng mềm (mm)
   * Tối thiểu 40mm (chuẩn ±40mm), với túi bản rộng >180mm màng mềm phồng tròn có thể ép tối đa ~24% chiều rộng (tối đa 65mm)
   */
  computeMaxWidthShrink(origW) {
    return Math.min(65, Math.max(40, Math.round(origW * 0.24)));
  },

  /**
   * Thử đóng số lượng túi vào 1 thùng cụ thể
   * @param {Object} bagResult - Kết quả từ BagCalculator
   * @param {Object} carton - Thông tin thùng carton {innerLength, innerWidth, innerHeight, outerLength, outerWidth, outerHeight, tareWeight, maxWeight}
   * @param {number} targetBags - Số lượng túi cần đóng trong 1 thùng (ví dụ 8, 12, 16, 20, 24, 30...)
   * @param {string} preference - 'all' | 'upright' (xếp đứng trưng bày) | 'flat' (xếp nằm)
   * @param {Object|null} tolerance - Dung sai xếp túi { widthOffsetMm, heightCompressMm, autoFlex (bool) }
   * @returns {Object} Chi tiết phương án đóng gói tốt nhất trong thùng này
   */
  testCartonFit(bagResult, carton, targetBags, preference = 'all', tolerance = null) {
    const origL = bagResult.actualFilled.length;
    const origW = bagResult.actualFilled.width;
    const origT = bagResult.actualFilled.thickness;
    const { grossWeightPerBagKg, netWeightPerBag } = bagResult.weights;
    const { innerLength: cL, innerWidth: cW, innerHeight: cH } = carton;

    const tol = tolerance || {};
    const maxHeadspaceMm = this.computeMaxHeadspaceCompress(bagResult);
    const maxWidthShrinkMm = this.computeMaxWidthShrink(origW);
    const userWidthOffset = Math.max(-maxWidthShrinkMm, Math.min(40, Number(tol.widthOffsetMm) || 0));
    const userHeightCompress = Math.max(0, Math.min(maxHeadspaceMm, Number(tol.heightCompressMm) || 0));
    const autoFlex = Boolean(tol.autoFlex);

    // Kích thước hiệu dụng cơ bản theo thanh trượt người dùng chọn
    const baseL = Math.max(40, Math.round(origL - userHeightCompress));
    const baseW = Math.max(40, Math.round(origW + userWidthOffset));
    const baseT = origT;

    const buildOrientations = (bL, bW, bT) => {
      let list = [
        {
          id: 'upright_length',
          name: 'Xếp Đứng Dọc (Trưng Bày)',
          description: 'Túi đứng thẳng, mặt túi hướng theo chiều dài thùng (mở nắp thấy ngay nhãn)',
          type: 'upright',
          dx: bW, dy: bT, dz: bL,
          axes: { x: 'W', y: 'T', z: 'L' },
          recommendedFor: ['doypack_zipper']
        },
        {
          id: 'upright_width',
          name: 'Xếp Đứng Ngang (Trưng Bày Xoay)',
          description: 'Túi đứng thẳng, mặt túi hướng theo chiều rộng thùng',
          type: 'upright',
          dx: bT, dy: bW, dz: bL,
          axes: { x: 'T', y: 'W', z: 'L' },
          recommendedFor: ['doypack_zipper']
        },
        {
          id: 'flat_length',
          name: 'Xếp Nằm Dọc (Nằm Phẳng)',
          description: 'Túi nằm bẹp, chiều dài túi theo chiều dài thùng',
          type: 'flat',
          dx: bL, dy: bW, dz: bT,
          axes: { x: 'L', y: 'W', z: 'T' },
          recommendedFor: ['three_side_seal', 'three_side_zipper']
        },
        {
          id: 'flat_width',
          name: 'Xếp Nằm Ngang (Nằm Phẳng Xoay)',
          description: 'Túi nằm bẹp, chiều dài túi theo chiều rộng thùng',
          type: 'flat',
          dx: bW, dy: bL, dz: bT,
          axes: { x: 'W', y: 'L', z: 'T' },
          recommendedFor: ['three_side_seal', 'three_side_zipper']
        },
        {
          id: 'side_length',
          name: 'Xếp Nghiêng Cạnh Dọc (Side Edge)',
          description: 'Túi đặt nghiêng/đứng trên cạnh bên, dọc theo thùng',
          type: 'side',
          dx: bL, dy: bT, dz: bW,
          axes: { x: 'L', y: 'T', z: 'W' },
          recommendedFor: []
        },
        {
          id: 'side_width',
          name: 'Xếp Nghiêng Cạnh Ngang (Side Edge Rotated)',
          description: 'Túi đặt nghiêng/đứng trên cạnh bên, ngang thùng',
          type: 'side',
          dx: bT, dy: bL, dz: bW,
          axes: { x: 'T', y: 'L', z: 'W' },
          recommendedFor: []
        }
      ];
      if (preference === 'upright') list = list.filter(o => o.type === 'upright');
      else if (preference === 'flat') list = list.filter(o => o.type === 'flat');
      return list;
    };

    const solveForDims = (bL, bW, bT, appliedWDelta, appliedHComp) => {
      const orientations = buildOrientations(bL, bW, bT);
      const sols = [];
      orientations.forEach(ori => {
        const maxNx = Math.floor(cL / ori.dx);
        const maxNy = Math.floor(cW / ori.dy);
        const maxNz = Math.floor(cH / ori.dz);
        if (maxNx * maxNy * maxNz < targetBags) return;

        const matchingCombos = [];
        const partialCombos = [];

        for (let nx = 1; nx <= maxNx; nx++) {
          for (let ny = 1; ny <= maxNy; ny++) {
            for (let nz = 1; nz <= maxNz; nz++) {
              const capacity = nx * ny * nz;
              const isExact = (capacity === targetBags);
              const isMinimalPartial = (!isExact && capacity > targetBags && (nx * ny * (nz - 1) < targetBags) && ((nx - 1) * ny * nz < targetBags) && (nx * (ny - 1) * nz < targetBags));
              if (!isExact && !isMinimalPartial) continue;

              const packL = nx * ori.dx;
              const packW = ny * ori.dy;
              const packH = nz * ori.dz;
              const gapL = cL - packL;
              const gapW = cW - packW;
              const gapH = cH - packH;

              let penalty = Math.abs(gapL - 10) + Math.abs(gapW - 10) + Math.abs(gapH - 10);
              penalty += Math.abs(appliedWDelta - userWidthOffset) * 1.2 + Math.abs(appliedHComp - userHeightCompress) * 0.5;
              if (ori.recommendedFor.includes(bagResult.bagTypeId)) penalty -= 25;
              if (ny === 1 && (maxNy === 1 || cW / Math.max(1, cL) < 0.72)) {
                penalty -= 18;
              }
              if (!isExact) {
                penalty += 35 + (capacity - targetBags) * 8;
              }

              const rowLabel = ny === 1 ? '1 Hàng Dọc' : `${ny} Hàng`;
              const oriWithRow = {
                ...ori,
                name: `${ori.name} — ${nx}×${ny}×${nz} (${rowLabel})`,
                rowCount: ny,
                isSingleRow: ny === 1
              };

              const combo = {
                nx, ny, nz,
                count: targetBags,
                gridCapacity: capacity,
                isPartialTopLayer: !isExact,
                packL, packW, packH,
                gapL, gapW, gapH,
                penalty,
                orientation: oriWithRow,
                effectiveDims: { length: bL, width: bW, thickness: bT },
                appliedWidthDeltaMm: appliedWDelta,
                appliedHeightCompressMm: appliedHComp
              };

              if (isExact) matchingCombos.push(combo);
              else partialCombos.push(combo);
            }
          }
        }
        const pool = matchingCombos.length > 0 ? matchingCombos : partialCombos;
        if (pool.length > 0) {
          pool.sort((a, b) => a.penalty - b.penalty);
          sols.push(pool[0]);
        }
      });
      return sols;
    };

    let validSolutions = solveForDims(baseL, baseW, baseT, userWidthOffset, userHeightCompress);

    // Tự động ép gọn giải tích chính xác cho từng tổ hợp (nx, ny, nz) trong biên độ Headspace (maxHeadspaceMm) & Ép rộng (maxWidthShrinkMm)
    if (validSolutions.length === 0 && autoFlex) {
      const minAllowL = Math.max(40, Math.round(origL - maxHeadspaceMm));
      const minAllowW = Math.max(40, Math.round(origW - maxWidthShrinkMm));
      const maxAllowW = Math.round(origW + 40);
      const minAllowT = Math.max(18, Math.round(origT * 0.88)); // cho phép độ phồng màng mềm ép nhẹ tối đa 12%

      const minOrientations = buildOrientations(minAllowL, minAllowW, minAllowT);
      minOrientations.forEach(ori => {
        const maxNx = Math.floor(cL / ori.dx);
        const maxNy = Math.floor(cW / ori.dy);
        const maxNz = Math.floor(cH / ori.dz);
        if (maxNx * maxNy * maxNz < targetBags) return;

        for (let nx = 1; nx <= maxNx; nx++) {
          for (let ny = 1; ny <= maxNy; ny++) {
            for (let nz = 1; nz <= maxNz; nz++) {
              const capacity = nx * ny * nz;
              const isExact = (capacity === targetBags);
              const isMinimalPartial = (!isExact && capacity > targetBags && (nx * ny * (nz - 1) < targetBags) && ((nx - 1) * ny * nz < targetBags) && (nx * (ny - 1) * nz < targetBags));
              if (!isExact && !isMinimalPartial) continue;

              // Tính giới hạn tối đa mỗi trục túi cho tổ hợp (nx, ny, nz)
              const slotByAxis = { L: Infinity, W: Infinity, T: Infinity };
              slotByAxis[ori.axes.x] = Math.floor(cL / nx);
              slotByAxis[ori.axes.y] = Math.floor(cW / ny);
              slotByAxis[ori.axes.z] = Math.floor(cH / nz);

              if (slotByAxis.L < minAllowL || slotByAxis.W < minAllowW || slotByAxis.T < minAllowT) continue;

              // Chọn kích thước hiệu dụng gần nhất với mức người dùng đang kéo nhưng vẫn vừa lọt slot
              const effL = Math.min(baseL, slotByAxis.L);
              const effW = Math.max(minAllowW, Math.min(maxAllowW, Math.min(baseW, slotByAxis.W)));
              const effT = Math.min(baseT, slotByAxis.T);

              const appliedHComp = Math.max(0, Math.round(origL - effL));
              const appliedWDelta = Math.round(effW - origW);

              if (appliedHComp > maxHeadspaceMm || appliedWDelta < -maxWidthShrinkMm) continue;

              const dimMap = { L: effL, W: effW, T: effT };
              const dx = dimMap[ori.axes.x];
              const dy = dimMap[ori.axes.y];
              const dz = dimMap[ori.axes.z];

              const packL = nx * dx;
              const packW = ny * dy;
              const packH = nz * dz;
              const gapL = cL - packL;
              const gapW = cW - packW;
              const gapH = cH - packH;
              if (gapL < 0 || gapW < 0 || gapH < 0) continue;

              let penalty = Math.abs(gapL - 8) + Math.abs(gapW - 8) + Math.abs(gapH - 8);
              penalty += Math.abs(appliedWDelta - userWidthOffset) * 1.1 + Math.abs(appliedHComp - userHeightCompress) * 0.45 + (baseT - effT) * 2.0;
              if (ori.recommendedFor.includes(bagResult.bagTypeId)) penalty -= 25;
              if (ny === 1 && (maxNy === 1 || cW / Math.max(1, cL) < 0.72)) penalty -= 15;
              if (!isExact) penalty += 35 + (capacity - targetBags) * 8;

              const rowLabel = ny === 1 ? '1 Hàng Dọc' : `${ny} Hàng`;
              validSolutions.push({
                nx, ny, nz,
                count: targetBags,
                gridCapacity: capacity,
                isPartialTopLayer: !isExact,
                packL, packW, packH,
                gapL, gapW, gapH,
                penalty,
                orientation: {
                  ...ori,
                  dx, dy, dz,
                  name: `${ori.name} — ${nx}×${ny}×${nz} (${rowLabel})`,
                  rowCount: ny,
                  isSingleRow: ny === 1
                },
                effectiveDims: { length: effL, width: effW, thickness: effT },
                appliedWidthDeltaMm: appliedWDelta,
                appliedHeightCompressMm: appliedHComp
              });
            }
          }
        }
      });
    }

    const orientations = buildOrientations(baseL, baseW, baseT);

    // Tính thể tích phủ bì thùng (CBM)
    const cbm = (carton.outerLength * carton.outerWidth * carton.outerHeight) / 1000000000;
    let bestSolution = null;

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

      const usedFlexNote = (chosen.appliedHeightCompressMm > 0 || chosen.appliedWidthDeltaMm !== 0)
        ? ` (Đã áp dụng xếp nén cao -${chosen.appliedHeightCompressMm}mm, sai số rộng ${chosen.appliedWidthDeltaMm >= 0 ? '+' : ''}${chosen.appliedWidthDeltaMm}mm).`
        : '';
      const singleRowNote = chosen.ny === 1
        ? ` Quy chế xếp 1 hàng dọc (${chosen.nx} túi dọc × 1 hàng ngang × ${chosen.nz} tầng) phù hợp thùng chiều rộng gọn.`
        : '';

      if (isWeightOverload) {
        fitStatus = 'overweight';
        fitBadge = 'Vượt Tải Trọng Thùng';
        fitColor = 'danger';
        advice = `Tổng trọng lượng ${grossWeightTotalKg.toFixed(1)}kg vượt quá tải trọng chịu lực của thùng (${carton.maxWeight}kg). Nên chọn thùng dày hơn hoặc giảm số túi/thùng.`;
      } else if (maxGap > APP_CONFIG.TOLERANCE.MAX_CARTON_CLEARANCE) {
        fitStatus = 'loose';
        fitBadge = 'Vừa Nhưng Rộng';
        fitColor = 'warning';
        advice = `Thùng còn dư khoảng trống lớn (dài: ${chosen.gapL}mm, rộng: ${chosen.gapW}mm, cao: ${chosen.gapH}mm).${usedFlexNote}${singleRowNote} Khuyến nghị chèn thêm túi khí/xốp hoặc chọn thùng nhỏ hơn.`;
      } else if (minGap < APP_CONFIG.TOLERANCE.MIN_CARTON_CLEARANCE) {
        fitStatus = 'tight';
        fitBadge = 'Rất Chật';
        fitColor = 'warning';
        advice = `Khe hở chỉ còn ${minGap}mm, thùng đóng khá cấn.${usedFlexNote}${singleRowNote} Cần đảm bảo công nhân miết/gập gọn miệng túi khi đóng.`;
      } else {
        advice += usedFlexNote + singleRowNote;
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
        allCombosCount: validSolutions.length,
        packingTolerance: {
          origDims: { length: origL, width: origW, thickness: origT },
          effectiveDims: chosen.effectiveDims,
          appliedWidthDeltaMm: chosen.appliedWidthDeltaMm,
          appliedHeightCompressMm: chosen.appliedHeightCompressMm,
          maxHeadspaceMm,
          maxWidthShrinkMm,
          autoFlex
        }
      };
    } else {
      // Không vừa đủ số túi targetBags — kiểm tra chi tiết thiếu chiều nào để hướng dẫn step-by-step
      const minL = autoFlex ? Math.max(40, origL - maxHeadspaceMm) : baseL;
      const minW = autoFlex ? Math.max(40, origW - maxWidthShrinkMm) : baseW;
      const flexOrientations = buildOrientations(minL, minW, baseT);

      let maxPossibleEver = 0;
      let maxOri = flexOrientations[0] || orientations[0];
      let bestDims = { nx: 0, ny: 0, nz: 0 };

      flexOrientations.forEach(ori => {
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

      // Chuẩn đoán cụ thể thiếu mm ở chiều nào
      const diagHints = [];
      if (preference === 'upright' && cH < minL) {
        diagHints.push(`Chiều cao lọt lòng thùng (${cH}mm) < chiều cao túi đứng sau gập miệng tối đa (${minL}mm, thiếu ${minL - cH}mm) — hãy chuyển sang "Tự Động" hoặc "Xếp Nằm"`);
      }
      if (maxOri && cW < maxOri.dy) {
        diagHints.push(`Chiều rộng thùng (${cW}mm) < cạnh ngang túi (${maxOri.dy}mm, thiếu ${maxOri.dy - cW}mm)`);
      }
      const diagText = diagHints.length > 0 ? ` Nguyên nhân: ${diagHints.join('; ')}.` : '';

      bestSolution = {
        carton,
        isFit: false,
        fitStatus: 'not_fit',
        fitBadge: 'Không Vừa (Thiếu Thể Tích)',
        fitColor: 'danger',
        advice: `Thùng này chỉ chứa tối đa ${maxPossibleEver} túi (theo cách ${maxOri ? maxOri.name : '--'}: ${bestDims.nx}x${bestDims.ny}x${bestDims.nz}), không đủ đóng ${targetBags} túi yêu cầu.${diagText}`,
        targetBags,
        actualBags: maxPossibleEver,
        maxPossibleBags: maxPossibleEver,
        nx: bestDims.nx,
        ny: bestDims.ny,
        nz: bestDims.nz,
        orientation: maxPossibleEver > 0 ? maxOri : null,
        weights: {
          netWeightTotalKg: parseFloat(((targetBags * netWeightPerBag) / 1000).toFixed(2)),
          cartonTareKg: carton.tareWeight,
          grossWeightTotalKg: parseFloat(((targetBags * grossWeightPerBagKg) + carton.tareWeight).toFixed(2)),
          isOverload: false
        },
        cbm: parseFloat(cbm.toFixed(4)),
        fillVolumeRate: 0,
        packingTolerance: {
          origDims: { length: origL, width: origW, thickness: origT },
          effectiveDims: { length: baseL, width: baseW, thickness: baseT },
          appliedWidthDeltaMm: userWidthOffset,
          appliedHeightCompressMm: userHeightCompress,
          maxHeadspaceMm,
          maxWidthShrinkMm,
          autoFlex
        }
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
   * @param {Object|null} tolerance
   * @returns {Array} Danh sách kết quả xếp hạng từ tối ưu nhất đến không vừa
   */
  findOptimalCartonFromList(bagResult, cartonList, targetBags, preference = 'all', tolerance = null) {
    const results = cartonList.map(carton => this.testCartonFit(bagResult, carton, targetBags, preference, tolerance));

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
   * Hỗ trợ đầy đủ cả 6 hướng (bao gồm xếp 1 hàng dọc cho thùng chiều rộng gọn lẫn 2+ hàng dọc) và dung sai nén túi
   * @param {Object} bagResult
   * @param {number} targetBags
   * @param {number} boardThickness - Độ dày thành thùng phủ bì (mm, mặc định 15mm cho sóng 5 lớp BC)
   * @param {string} preference - 'all' | 'upright' | 'flat'
   * @param {Object|null} tolerance - { widthOffsetMm, heightCompressMm, autoFlex }
   */
  suggestCartonDimensions(bagResult, targetBags, boardThickness = 15, preference = 'all', tolerance = null) {
    const tol = tolerance || {};
    const maxHeadspaceMm = this.computeMaxHeadspaceCompress(bagResult);
    const maxWidthShrinkMm = this.computeMaxWidthShrink(bagResult.actualFilled.width);
    const wDelta = Math.max(-maxWidthShrinkMm, Math.min(40, Number(tol.widthOffsetMm) || 0));
    const hComp = Math.max(0, Math.min(maxHeadspaceMm, Number(tol.heightCompressMm) || 0));

    const bL = Math.max(40, Math.round(bagResult.actualFilled.length - hComp));
    const bW = Math.max(40, Math.round(bagResult.actualFilled.width + wDelta));
    const bT = bagResult.actualFilled.thickness;

    // Tìm các tổ hợp phân tích số targetBags = nx * ny * nz (bao gồm cả ny = 1 hàng dọc!)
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

    // Đủ 6 hướng đặt túi khả thi (kể cả hướng xoay ngang để xếp 1 hàng dọc gọn chiều rộng!)
    let orientations = [
      { id: 'upright_width', type: 'upright', dx: bT, dy: bW, dz: bL, name: 'Xếp Đứng Ngang (1 Hàng Dọc / Nối Đuôi)' },
      { id: 'upright_length', type: 'upright', dx: bW, dy: bT, dz: bL, name: 'Xếp Đứng Dọc (Trưng Bày)' },
      { id: 'flat_length', type: 'flat', dx: bL, dy: bW, dz: bT, name: 'Xếp Nằm Dọc (Phẳng)' },
      { id: 'flat_width', type: 'flat', dx: bW, dy: bL, dz: bT, name: 'Xếp Nằm Ngang (Phẳng Xoay)' },
      { id: 'side_length', type: 'side', dx: bL, dy: bT, dz: bW, name: 'Xếp Nghiêng Cạnh Dọc' },
      { id: 'side_width', type: 'side', dx: bT, dy: bL, dz: bW, name: 'Xếp Nghiêng Cạnh Ngang' }
    ];

    if (preference === 'upright') {
      orientations = orientations.filter(o => o.type === 'upright');
    } else if (preference === 'flat') {
      orientations = orientations.filter(o => o.type === 'flat');
    }

    let bestOption = null;
    let bestScore = Infinity;

    factors.forEach(f => {
      orientations.forEach(ori => {
        const innerL = f.nx * ori.dx + 12; // +12mm khe hở kỹ thuật chuẩn
        const innerW = f.ny * ori.dy + 12;
        const innerH = f.nz * ori.dz + 12;

        if (innerL >= innerW && innerH >= 80 && innerH <= 550 && innerL <= 750 && innerW <= 600) {
          const ratio = innerL / innerW;
          let score = Math.abs(ratio - 1.45) + Math.abs(innerW / innerH - 1.0) * 0.8;
          // Với số lượng túi nhỏ/trung bình (<= 8 túi), ưu tiên quy chế 1 hàng dọc (ny === 1) gọn gàng, thực tế
          if (targetBags <= 8 && f.ny === 1) {
            score -= 0.45;
          }
          if (score < bestScore) {
            bestScore = score;
            const rowLabel = f.ny === 1 ? '1 Hàng Dọc' : `${f.ny} Hàng Dọc`;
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
              orientation: { ...ori, name: `${ori.name} — ${rowLabel}` }
            };
          }
        }
      });
    });

    if (!bestOption && factors.length > 0) {
      const f = factors.find(x => x.ny === 1) || factors[0];
      const ori = orientations[0];
      const rawL = f.nx * ori.dx + 12;
      const rawW = f.ny * ori.dy + 12;
      const innerL = Math.max(rawL, rawW);
      const innerW = Math.min(rawL, rawW);
      const innerH = f.nz * ori.dz + 12;
      bestOption = {
        innerLength: Math.round(innerL),
        innerWidth: Math.round(innerW),
        innerHeight: Math.round(innerH),
        outerLength: Math.round(innerL + boardThickness),
        outerWidth: Math.round(innerW + boardThickness),
        outerHeight: Math.round(innerH + boardThickness),
        nx: f.nx, ny: f.ny, nz: f.nz,
        orientation: ori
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

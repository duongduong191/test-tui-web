/**
 * APP.JS - Điều khiển luồng ứng dụng, quản lý trạng thái, tương tác UI và xuất Spec
 */

// Trạng thái toàn cục của ứng dụng (State)
const AppState = {
  // 1. Dữ liệu Túi
  bag: {
    typeId: 'doypack_zipper',
    presetId: 'mango_iqf_20x20',
    density: 0.52,
    netWeight: 500,        // gram (500g, 1000g phổ biến cho trái cây đông lạnh)
    tareWeight: 14,        // gram
    flatWidth: 180,        // mm
    flatHeight: 260,       // mm
    gusset: 40,            // mm
    sealMargin: 8,         // mm
    zipperOffset: 32,      // mm
    // Kích thước phồng tùy chỉnh (nếu đo thực tế)
    customFilled: {
      enabled: false,
      length: 250,
      width: 175,
      thickness: 65
    },
    // Ảnh chụp túi đứng thực tế sau khi đóng
    photoUrl: null
  },

  // Danh mục trái cây người dùng tự bổ sung
  customFruits: [],

  // 2. Dữ liệu Thùng Carton
  carton: {
    targetBags: 20,        // Số túi cần đóng vào 1 thùng
    selectedCartonId: 'CT-M03',
    cartonList: [],
    mode: 'preset',        // 'preset' | 'custom'
    packingPreference: 'all', // 'all' (tự động) | 'upright' (xếp đứng trưng bày) | 'flat' (xếp nằm)
    tolerance: {
      widthOffsetMm: 0,       // Sai số chiều rộng túi: -40..+40 mm
      heightCompressMm: 20,   // Nén/gập chiều cao túi theo headspace: 0..40 mm (phổ biến 10-40mm)
      autoFlex: true          // Tự động ép gọn trong dung sai nếu kích thước gốc hơi sát
    },
    customCarton: {
      id: 'CT-CUSTOM',
      name: 'Thùng Tự Chỉnh Theo Ý Muốn',
      innerLength: 420,
      innerWidth: 300,
      innerHeight: 260,
      outerLength: 435,
      outerWidth: 315,
      outerHeight: 275,
      boardType: '5 Lớp BC (+15mm)',
      tareWeight: 0.58,
      maxWeight: 20,
      boardThickness: 15
    },
    testResult: null,      // Kết quả đóng thùng hiện tại
    optimalSearchResult: null
  },

  // 3. Dữ liệu Pallet
  pallet: {
    palletTypeId: 'pallet_1200_1000', // 'pallet_1200_1000' | 'pallet_800_1200' | 'pallet_800_1000' | 'pallet_custom'
    customPallet: {
      length: 1100,
      width: 1100,
      baseHeight: 150,
      palletWeight: 20
    },
    maxHeight: 1650,       // mm
    maxWeight: 1000,       // kg
    maxOverhang: 0,        // mm
    selectedPatternId: null,
    optimizationResult: null,
    currentTierFilter: 999
  },

  // 4. Thông tin đơn hàng
  order: {
    name: 'Đơn hàng Xoài Đông Lạnh Tạo Hình 20x20mm Xuất Khẩu',
    code: 'ORD-2026-IQF-MANGO-01',
    customer: 'Công ty CP Nông Sản Thực Phẩm Đông Lạnh',
    date: new Date().toISOString().split('T')[0]
  },

  // 5. Kết quả tính toán
  bagResult: null,
  cartonResult: null,
  palletResult: null,

  // 3D Visualizer Instance
  visualizer: null
};

// Khởi chạy khi DOM sẵn sàng
document.addEventListener('DOMContentLoaded', () => {
  initApp();
});

function initApp() {
  loadFruitsList();
  loadCartonsList();
  initVisualizer();
  bindUIEvents();
  populateDensityPresets();
  populateCartonDropdown();
  runAllCalculations();
  render2DPalletCanvas();
  if (window.lucide && typeof lucide.createIcons === 'function') {
    lucide.createIcons();
  }
}

/* =========================================================================
   1. QUẢN LÝ DỮ LIỆU TRÁI CÂY ĐÔNG LẠNH (LocalStorage)
   ========================================================================= */
function loadFruitsList() {
  const saved = localStorage.getItem(APP_CONFIG.STORAGE_KEY_FRUITS);
  if (saved) {
    try {
      AppState.customFruits = JSON.parse(saved);
    } catch (e) {
      AppState.customFruits = [];
    }
  } else {
    AppState.customFruits = [];
  }
}

function saveFruitsList() {
  localStorage.setItem(APP_CONFIG.STORAGE_KEY_FRUITS, JSON.stringify(AppState.customFruits));
}

function getAllFruits() {
  return [...APP_CONFIG.DENSITY_PRESETS, ...AppState.customFruits];
}

/* =========================================================================
   1.2 QUẢN LÝ DỮ LIỆU THÙNG CARTON (LocalStorage)
   ========================================================================= */
function loadCartonsList() {
  const saved = localStorage.getItem(APP_CONFIG.STORAGE_KEY_CARTONS);
  if (saved) {
    try {
      AppState.carton.cartonList = JSON.parse(saved);
    } catch (e) {
      AppState.carton.cartonList = [...APP_CONFIG.DEFAULT_CARTONS];
    }
  } else {
    AppState.carton.cartonList = [...APP_CONFIG.DEFAULT_CARTONS];
  }
}

function saveCartonsList() {
  localStorage.setItem(APP_CONFIG.STORAGE_KEY_CARTONS, JSON.stringify(AppState.carton.cartonList));
}

function resetDefaultCartons() {
  if (confirm('Bạn có chắc chắn muốn khôi phục danh sách thùng carton về mặc định?')) {
    AppState.carton.cartonList = [...APP_CONFIG.DEFAULT_CARTONS];
    saveCartonsList();
    populateCartonDropdown();
    renderCartonManagerTable();
    runCartonCalculation();
    showToast('Đã khôi phục danh sách thùng mặc định thành công!', 'success');
  }
}

/* =========================================================================
   2. KHỞI TẠO 3D VISUALIZER
   ========================================================================= */
function initVisualizer() {
  try {
    AppState.visualizer = new Visualizer3D('carton3DContainer', 'pallet3DContainer');
  } catch (e) {
    console.error('Không thể khởi tạo 3D Visualizer:', e);
  }
  try {
    if (typeof BagVisualizer3D !== 'undefined') {
      AppState.bagVisualizer = new BagVisualizer3D('bag3DContainer');
    }
  } catch (e) {
    console.error('Không thể khởi tạo 3D Bag Visualizer:', e);
  }
}

/* =========================================================================
   3. RENDER DROPDOWNS & PRESETS (MẶT HÀNG TRÁI CÂY ĐÔNG LẠNH)
   ========================================================================= */
function populateDensityPresets() {
  const select = document.getElementById('densityPresetSelect');
  if (!select) return;

  select.innerHTML = '';
  const allFruits = getAllFruits();

  // Nhóm 1: Xoài Đông Lạnh IQF
  const groupMango = document.createElement('optgroup');
  groupMango.label = '🥭 Xoài Đông Lạnh (IQF Mango)';

  // Nhóm 2: Các loại Trái Cây Đông Lạnh Khác
  const groupOtherFruits = document.createElement('optgroup');
  groupOtherFruits.label = '🍓 Trái Cây Đông Lạnh Khác';

  // Nhóm 3: Trái Cây Do Bạn Bổ Sung
  const groupUserFruits = document.createElement('optgroup');
  groupUserFruits.label = '⭐ Trái Cây Bổ Sung (Do Bạn Thêm Vào)';

  // Nhóm 4: Tùy Chỉnh
  const groupCustom = document.createElement('optgroup');
  groupCustom.label = '⚙️ Tùy Chỉnh Thủ Công';

  allFruits.forEach(item => {
    const opt = document.createElement('option');
    opt.value = item.id;
    opt.textContent = `${item.name} (~${item.density} g/ml)`;
    if (item.id === AppState.bag.presetId) opt.selected = true;

    if (item.isCustom) {
      groupUserFruits.appendChild(opt);
    } else if (item.id.startsWith('mango_')) {
      groupMango.appendChild(opt);
    } else if (item.id === 'custom') {
      groupCustom.appendChild(opt);
    } else {
      groupOtherFruits.appendChild(opt);
    }
  });

  select.appendChild(groupMango);
  select.appendChild(groupOtherFruits);
  if (AppState.customFruits.length > 0) {
    select.appendChild(groupUserFruits);
  }
  select.appendChild(groupCustom);

  // Tìm và hiển thị thông tin loại trái cây hiện tại
  const currentFruit = allFruits.find(f => f.id === AppState.bag.presetId) || allFruits[0];
  if (currentFruit) {
    updateFruitInfoCard(currentFruit);
  }
}

function updateFruitInfoCard(fruit) {
  const noteEl = document.getElementById('fruitNoteText');
  const sizeBadge = document.getElementById('fruitCutSizeBadge');
  const deleteBtn = document.getElementById('btnDeleteCurrentFruit');

  if (noteEl) noteEl.textContent = fruit.note || 'Mặt hàng trái cây đông lạnh cấp đông rời IQF.';
  if (sizeBadge) sizeBadge.textContent = fruit.cutSize ? `Kích thước cắt: ${fruit.cutSize}` : 'Tạo hình IQF';

  // Nếu là mặt hàng do người dùng tự thêm, cho phép xóa
  if (deleteBtn) {
    if (fruit.isCustom) {
      deleteBtn.classList.remove('hidden');
    } else {
      deleteBtn.classList.add('hidden');
    }
  }
}

function populateCartonDropdown() {
  const select = document.getElementById('cartonSelect');
  if (!select) return;

  select.innerHTML = '';
  AppState.carton.cartonList.forEach(c => {
    const opt = document.createElement('option');
    opt.value = c.id;
    opt.textContent = `${c.name} [Lọt lòng: ${c.innerLength}x${c.innerWidth}x${c.innerHeight}mm]`;
    if (c.id === AppState.carton.selectedCartonId) opt.selected = true;
    select.appendChild(opt);
  });
}

/* =========================================================================
   4. TÍNH TOÁN LOGIC CHÍNH (CALCULATION ENGINES)
   ========================================================================= */
function runAllCalculations() {
  runBagCalculation();
  runCartonCalculation();
  runPalletCalculation();
  updateSpecSheetUI();
}

/**
 * BƯỚC 1: Tính toán dung tích và kiểm tra Túi
 */
function runBagCalculation() {
  const customFilled = AppState.bag.customFilled.enabled ? {
    length: parseFloat(document.getElementById('actualLengthInput')?.value) || AppState.bag.customFilled.length,
    width: parseFloat(document.getElementById('actualWidthInput')?.value) || AppState.bag.customFilled.width,
    thickness: parseFloat(document.getElementById('actualThicknessInput')?.value) || AppState.bag.customFilled.thickness
  } : null;

  const params = {
    bagTypeId: AppState.bag.typeId,
    width: AppState.bag.flatWidth,
    height: AppState.bag.flatHeight,
    gusset: AppState.bag.gusset,
    sealMargin: AppState.bag.sealMargin,
    zipperOffset: AppState.bag.zipperOffset,
    netWeight: AppState.bag.netWeight,
    density: AppState.bag.density,
    bagTareWeight: AppState.bag.tareWeight,
    customFilled
  };

  AppState.bagResult = BagCalculator.calculateBag(params);
  updateBagUI(AppState.bagResult);

  // Render 3D Túi & Dung tích hàng bên trong
  if (AppState.bagVisualizer) {
    const presetSelect = document.getElementById('densityPresetSelect');
    const selectedId = presetSelect ? presetSelect.value : '';
    const selectedName = presetSelect && presetSelect.selectedOptions[0] ? presetSelect.selectedOptions[0].textContent : '';
    AppState.bagVisualizer.renderBag(params, AppState.bagResult, { id: selectedId, name: selectedName });
  }
}

/**
 * BƯỚC 2: Thử đóng Thùng Carton (Hỗ trợ cả Thùng Sẵn Có và Tự Chỉnh Size Tùy Ý)
 */
function runCartonCalculation() {
  if (!AppState.bagResult) return;

  const targetBags = parseInt(document.getElementById('targetBagsInput')?.value) || AppState.carton.targetBags;
  AppState.carton.targetBags = targetBags;

  // Lấy thùng tùy theo chế độ (Thùng sẵn có vs Thùng tự chỉnh)
  let carton;
  if (AppState.carton.mode === 'custom') {
    carton = AppState.carton.customCarton;
  } else {
    carton = AppState.carton.cartonList.find(c => c.id === AppState.carton.selectedCartonId) || AppState.carton.cartonList[0];
  }
  if (!carton) return;

  const preference = AppState.carton.packingPreference || 'all';
  const tolerance = AppState.carton.tolerance || { widthOffsetMm: 0, heightCompressMm: 20, autoFlex: true };

  // Thử đóng thùng (có xét đến ưu tiên Xếp đứng/nằm + Dung sai rộng ±40mm & nén cao headspace 10-40mm)
  AppState.cartonResult = CartonOptimizer.testCartonFit(AppState.bagResult, carton, targetBags, preference, tolerance);

  // Quét tìm phương án tối ưu trong toàn bộ kho thùng để gợi ý
  AppState.carton.optimalSearchResult = CartonOptimizer.findOptimalCartonFromList(
    AppState.bagResult,
    AppState.carton.cartonList,
    targetBags,
    preference,
    tolerance
  );

  // Cập nhật thông tin Dung Sai & Nén Gập Túi trên UI Tab 2
  const pt = AppState.cartonResult && AppState.cartonResult.packingTolerance;
  if (pt) {
    const hSlider = document.getElementById('cartonHeightCompSlider');
    if (hSlider && pt.maxHeadspaceMm) {
      hSlider.max = String(pt.maxHeadspaceMm);
    }
    const wSlider = document.getElementById('cartonWidthTolSlider');
    if (wSlider && pt.maxWidthShrinkMm) {
      wSlider.min = String(-pt.maxWidthShrinkMm);
    }

    const maxHintEl = document.getElementById('cartonMaxHeadspaceHint');
    if (maxHintEl) maxHintEl.textContent = `Gập miệng tối đa: ~${pt.maxHeadspaceMm} mm`;

    const summaryEl = document.getElementById('cartonEffectiveBagSummary');
    if (summaryEl) {
      const o = pt.origDims;
      const e = pt.effectiveDims;
      const wSign = pt.appliedWidthDeltaMm >= 0 ? `+${pt.appliedWidthDeltaMm}` : `${pt.appliedWidthDeltaMm}`;
      summaryEl.innerHTML =
        `<span class="text-slate-500">Gốc:</span> <strong>${o.length}×${o.width}×${o.thickness}</strong> ` +
        `<span class="text-sky-600">→ Xếp thùng:</span> <strong class="text-blue-700">${e.length}×${e.width}×${e.thickness} mm</strong> ` +
        `<span class="text-[10px] text-amber-700">(Cao -${pt.appliedHeightCompressMm}mm, Rộng ${wSign}mm)</span>`;
    }
  }

  updateCartonUI(AppState.cartonResult, AppState.carton.optimalSearchResult);

  // Render 3D Thùng Carton với hình dáng 3D thật của loại túi + màu trái cây từ Tab 1
  if (AppState.visualizer) {
    const presetSelect = document.getElementById('densityPresetSelect');
    const selectedId = presetSelect ? presetSelect.value : '';
    const selectedName = presetSelect && presetSelect.selectedOptions[0] ? presetSelect.selectedOptions[0].textContent : '';
    AppState.visualizer.renderCarton(AppState.cartonResult, AppState.bagResult, { id: selectedId, name: selectedName });
  }
}

/**
 * BƯỚC 3: Tối ưu Xếp Pallet
 */
function runPalletCalculation() {
  if (!AppState.cartonResult || !AppState.cartonResult.isFit) {
    // Nếu thùng chưa vừa, chưa thể xếp pallet
    updatePalletUINoFit();
    return;
  }

  const palletTypeId = AppState.pallet.palletTypeId;
  const customPallet = {
    length: parseFloat(document.getElementById('customPalletLengthInput')?.value) || AppState.pallet.customPallet.length,
    width: parseFloat(document.getElementById('customPalletWidthInput')?.value) || AppState.pallet.customPallet.width,
    baseHeight: parseFloat(document.getElementById('customPalletBaseHeightInput')?.value) || AppState.pallet.customPallet.baseHeight,
    palletWeight: parseFloat(document.getElementById('customPalletWeightInput')?.value) || AppState.pallet.customPallet.palletWeight
  };
  AppState.pallet.customPallet = customPallet;

  const constraints = {
    maxHeight: parseFloat(document.getElementById('palletMaxHeightInput')?.value) || AppState.pallet.maxHeight,
    maxWeight: parseFloat(document.getElementById('palletMaxWeightInput')?.value) || AppState.pallet.maxWeight,
    maxOverhang: parseFloat(document.getElementById('palletMaxOverhangInput')?.value) || AppState.pallet.maxOverhang,
    customPallet: palletTypeId === 'pallet_custom' ? customPallet : null
  };

  const optimization = PalletOptimizer.optimizePallet(AppState.cartonResult, palletTypeId, constraints);
  AppState.pallet.optimizationResult = optimization;

  // Chọn pattern tối ưu hoặc pattern do người dùng bấm chọn
  let currentPattern = optimization.bestPattern;
  if (AppState.pallet.selectedPatternId) {
    const found = optimization.allPatterns.find(p => p.id === AppState.pallet.selectedPatternId);
    if (found) currentPattern = found;
  }

  AppState.palletResult = currentPattern;
  updatePalletUI(optimization, currentPattern);

  // Render 3D Pallet
  if (AppState.visualizer && currentPattern) {
    AppState.visualizer.renderPallet(currentPattern, AppState.pallet.currentTierFilter);
  }

  // Render 2D Top-down Pallet Canvas
  render2DPalletCanvas();
}

/* =========================================================================
   5. CẬP NHẬT GIAO DIỆN NGƯỜI DÙNG (UI BINDINGS)
   ========================================================================= */

function updateBagUI(res) {
  if (!res) return;

  // Cập nhật các chỉ số thể tích
  document.getElementById('bagProductVolume').textContent = `${res.productVolume} ml`;
  document.getElementById('bagMaxVolume').textContent = `${res.maxBagVolume} ml`;
  document.getElementById('bagSafeVolume').textContent = `${res.safeVolume} ml`;
  document.getElementById('bagFillRatioText').textContent = `${res.fillRatio}%`;

  // Chú thích quy đổi thể tích ra Gram (g) theo yêu cầu
  const density = AppState.bag.density || 0.52;
  const prodGram = res.weights.netWeightPerBag;
  const maxGram = Math.round(res.maxBagVolume * density);
  const safeGram = Math.round(res.safeVolume * density);

  const prodEq = document.getElementById('bagProductWeightEq');
  const maxEq = document.getElementById('bagMaxWeightEq');
  const safeEq = document.getElementById('bagSafeWeightEq');
  const headText = document.getElementById('bagHeadspaceText');

  if (prodEq) prodEq.textContent = `${prodGram} g`;
  if (maxEq) maxEq.textContent = `~${maxGram} g`;
  if (safeEq) safeEq.textContent = `~${safeGram} g`;
  if (headText) headText.textContent = `${Math.max(0, 100 - res.fillRatio)}%`;
  
  // Thanh tiến trình
  const progressBar = document.getElementById('bagFillProgressBar');
  if (progressBar) {
    progressBar.style.width = `${Math.min(res.fillRatio, 100)}%`;
    progressBar.className = `h-2.5 rounded-full transition-all duration-300 ${
      res.fillRatio > 100 ? 'bg-red-500' : (res.fillRatio > 85 ? 'bg-amber-500' : 'bg-emerald-500')
    }`;
  }

  // Trạng thái & Khuyến nghị
  const statusBadge = document.getElementById('bagStatusBadge');
  if (statusBadge) {
    statusBadge.textContent = res.statusText;
    statusBadge.className = `badge badge-${res.statusColor}`;
  }
  document.getElementById('bagRecommendation').textContent = res.recommendation;

  // Kích thước phồng ước tính
  document.getElementById('calcFilledLength').textContent = `${res.estimatedFilled.length} mm`;
  document.getElementById('calcFilledWidth').textContent = `${res.estimatedFilled.width} mm`;
  document.getElementById('calcFilledThickness').textContent = `${res.estimatedFilled.thickness} mm`;

  // Cập nhật vào input kích thước thực tế nếu chưa bị ghi đè
  if (!AppState.bag.customFilled.enabled) {
    const lenInput = document.getElementById('actualLengthInput');
    const widInput = document.getElementById('actualWidthInput');
    const thickInput = document.getElementById('actualThicknessInput');
    if (lenInput) lenInput.value = res.estimatedFilled.length;
    if (widInput) widInput.value = res.estimatedFilled.width;
    if (thickInput) thickInput.value = res.estimatedFilled.thickness;
  }

  // Trọng lượng 1 túi
  document.getElementById('bagGrossWeightText').textContent = `${res.weights.grossWeightPerBagGram}g (${res.weights.grossWeightPerBagKg.toFixed(3)} kg)`;
}

function renderBagPhotoUI(dataUrl, fileName = '') {
  const img = document.getElementById('bagPhotoImg');
  const placeholder = document.getElementById('bagPhotoPlaceholder');
  const removeBtn = document.getElementById('btnRemoveBagPhoto');
  const nameLabel = document.getElementById('bagPhotoFileName');

  if (dataUrl) {
    if (img) { img.src = dataUrl; img.classList.remove('hidden'); }
    if (placeholder) placeholder.classList.add('hidden');
    if (removeBtn) removeBtn.classList.remove('hidden');
    if (nameLabel) nameLabel.textContent = fileName || 'Ảnh túi đã tải';
  } else {
    if (img) { img.src = ''; img.classList.add('hidden'); }
    if (placeholder) placeholder.classList.remove('hidden');
    if (removeBtn) removeBtn.classList.add('hidden');
    if (nameLabel) nameLabel.textContent = 'Chưa có ảnh';
  }
}

function updateCartonUI(res, optimalSearch) {
  if (!res) return;

  const carton = res.carton;
  document.getElementById('cartonInnerDims').textContent = `${carton.innerLength} x ${carton.innerWidth} x ${carton.innerHeight} mm`;
  document.getElementById('cartonOuterDims').textContent = `${carton.outerLength} x ${carton.outerWidth} x ${carton.outerHeight} mm`;
  document.getElementById('cartonBoardType').textContent = carton.boardType;
  document.getElementById('cartonTareWeight').textContent = `${carton.tareWeight} kg`;
  document.getElementById('cartonMaxWeight').textContent = `${carton.maxWeight} kg`;

  // Cập nhật giá trị vào các ô input tự chỉnh (nếu người dùng không đang gõ trực tiếp)
  const inLength = document.getElementById('customInnerLengthInput');
  const inWidth = document.getElementById('customInnerWidthInput');
  const inHeight = document.getElementById('customInnerHeightInput');
  const inMaxW = document.getElementById('customMaxWeightInput');
  const inTareW = document.getElementById('customTareWeightInput');
  const outCalc = document.getElementById('customOuterDimsCalc');

  if (AppState.carton.mode === 'custom') {
    if (inLength && document.activeElement !== inLength) inLength.value = carton.innerLength;
    if (inWidth && document.activeElement !== inWidth) inWidth.value = carton.innerWidth;
    if (inHeight && document.activeElement !== inHeight) inHeight.value = carton.innerHeight;
    if (inMaxW && document.activeElement !== inMaxW) inMaxW.value = carton.maxWeight;
    if (inTareW && document.activeElement !== inTareW) inTareW.value = carton.tareWeight;
  }
  if (outCalc) outCalc.textContent = `${carton.outerLength} x ${carton.outerWidth} x ${carton.outerHeight} mm`;

  const fitBadgeEl = document.getElementById('cartonFitBadge');
  if (fitBadgeEl) {
    fitBadgeEl.textContent = res.fitBadge;
    fitBadgeEl.className = `badge badge-${res.fitColor} text-sm px-3 py-1 font-semibold`;
  }
  document.getElementById('cartonAdviceText').textContent = res.advice;

  const specBox = document.getElementById('cartonSpecBox');
  const noFitAlert = document.getElementById('cartonNoFitAlert');

  if (res.isFit) {
    if (specBox) specBox.classList.remove('hidden');
    if (noFitAlert) noFitAlert.classList.add('hidden');

    document.getElementById('cartonMatrixText').textContent = `${res.nx} (dài) x ${res.ny} (rộng) x ${res.nz} (lớp) = ${res.actualBags} túi`;
    document.getElementById('cartonOrientationText').textContent = res.orientation.name;
    document.getElementById('cartonClearanceText').textContent = `Dài: +${res.clearance.gapL}mm | Rộng: +${res.clearance.gapW}mm | Cao: +${res.clearance.gapH}mm`;
    document.getElementById('cartonNetWeight').textContent = `${res.weights.netWeightTotalKg} kg`;
    document.getElementById('cartonGrossWeight').textContent = `${res.weights.grossWeightTotalKg} kg`;
    document.getElementById('cartonCbmText').textContent = `${res.cbm} m³`;
    document.getElementById('cartonFillRate').textContent = `${res.fillVolumeRate}%`;
  } else {
    if (specBox) specBox.classList.add('hidden');
    if (noFitAlert) noFitAlert.classList.remove('hidden');
  }

  // Gợi ý thùng tối ưu nhất từ kho
  const optSuggestCard = document.getElementById('optimalCartonSuggestion');
  if (optSuggestCard && optimalSearch && optimalSearch.hasFitOption) {
    const bestC = optimalSearch.bestCartonResult;
    optSuggestCard.classList.remove('hidden');
    document.getElementById('optimalCartonName').textContent = `${bestC.carton.name} (${bestC.carton.id})`;
    document.getElementById('optimalCartonDetails').textContent = `Lọt lòng ${bestC.carton.innerLength}x${bestC.carton.innerWidth}x${bestC.carton.innerHeight}mm • Xếp ${bestC.nx}x${bestC.ny}x${bestC.nz} (${bestC.orientation.name}) • Thể tích chiếm ${bestC.fillVolumeRate}%`;
  } else if (optSuggestCard) {
    optSuggestCard.classList.add('hidden');
  }
}

function updatePalletUI(optimization, currentPattern) {
  const container = document.getElementById('palletPatternsList');
  const statsCard = document.getElementById('palletStatsSummary');
  const alertNoFit = document.getElementById('palletNoFitAlert');

  if (!currentPattern || !optimization || optimization.allPatterns.length === 0) {
    updatePalletUINoFit();
    return;
  }

  if (alertNoFit) alertNoFit.classList.add('hidden');
  if (statsCard) statsCard.classList.remove('hidden');

  // Render danh sách các Pattern cards để người dùng bấm chọn
  if (container) {
    container.innerHTML = '';
    optimization.allPatterns.forEach(pat => {
      const isSelected = pat.id === currentPattern.id;
      const card = document.createElement('div');
      card.className = `pattern-card p-3 rounded-lg border bg-white ${isSelected ? 'active ring-2 ring-blue-500' : 'hover:border-blue-300'}`;
      card.innerHTML = `
        <div class="flex items-center justify-between mb-1.5">
          <span class="text-xs font-bold text-slate-800">${pat.name}</span>
          ${pat.isOptimal ? '<span class="badge badge-success text-[10px]">Tối Ưu Nhất</span>' : ''}
        </div>
        <div class="grid grid-cols-3 gap-1 text-[11px] text-slate-600">
          <div><span class="text-slate-400">1 Lớp:</span> <strong class="text-slate-800">${pat.boxesPerTier}</strong> thùng</div>
          <div><span class="text-slate-400">Số lớp:</span> <strong class="text-slate-800">${pat.tiers}</strong> tầng</div>
          <div><span class="text-slate-400">Tổng:</span> <strong class="text-blue-600 font-bold">${pat.totalCartons}</strong> thùng</div>
        </div>
        <div class="mt-2 flex items-center justify-between text-[11px] text-slate-500 border-t pt-1.5 border-slate-100">
          <span>Phủ sàn: <strong class="text-slate-700">${pat.areaUtilization}%</strong></span>
          <span>Cao: <strong class="text-slate-700">${pat.totalHeight}mm</strong></span>
          <span>Nặng: <strong class="text-slate-700">${pat.totalGrossWeight}kg</strong></span>
        </div>
      `;
      card.addEventListener('click', () => {
        AppState.pallet.selectedPatternId = pat.id;
        runPalletCalculation();
      });
      container.appendChild(card);
    });
  }

  // Cập nhật Bảng Thống kê Tóm tắt của Pattern đang chọn
  document.getElementById('palletBoxesPerTier').textContent = `${currentPattern.boxesPerTier} thùng`;
  document.getElementById('palletTiersCount').textContent = `${currentPattern.tiers} lớp (tầng)`;
  document.getElementById('palletTotalCartons').textContent = `${currentPattern.totalCartons} thùng`;
  document.getElementById('palletTotalBags').textContent = `${currentPattern.totalBags.toLocaleString('vi-VN')} túi`;
  document.getElementById('palletTotalGrossWeight').textContent = `${currentPattern.totalGrossWeight} kg`;
  document.getElementById('palletCargoWeight').textContent = `${currentPattern.cargoWeight} kg (Đế: ${currentPattern.palletWeight}kg)`;
  document.getElementById('palletTotalHeight').textContent = `${currentPattern.totalHeight} mm`;
  document.getElementById('palletAreaUtilization').textContent = `${currentPattern.areaUtilization}%`;
  document.getElementById('palletVolumeUtilization').textContent = `${currentPattern.volumeUtilization}%`;
  document.getElementById('palletLimitReason').textContent = currentPattern.limitReason;

  // Cập nhật thanh trượt xem từng tầng (Layer Slider)
  const tierSlider = document.getElementById('palletTierSlider');
  const tierSliderVal = document.getElementById('palletTierSliderVal');
  if (tierSlider) {
    tierSlider.max = currentPattern.tiers;
    tierSlider.value = Math.min(tierSlider.value, currentPattern.tiers) || currentPattern.tiers;
    if (tierSliderVal) tierSliderVal.textContent = `${tierSlider.value} / ${currentPattern.tiers}`;
  }
}

function updatePalletUINoFit() {
  const statsCard = document.getElementById('palletStatsSummary');
  const alertNoFit = document.getElementById('palletNoFitAlert');
  const container = document.getElementById('palletPatternsList');

  if (statsCard) statsCard.classList.add('hidden');
  if (alertNoFit) alertNoFit.classList.remove('hidden');
  if (container) container.innerHTML = '<div class="text-sm text-slate-400 p-4 text-center">Vui lòng hoàn thành chọn thùng vừa vặn ở Bước 2 trước khi xếp pallet.</div>';
}

/* =========================================================================
   6. VẼ SƠ ĐỒ 2D MẶT SÀN PALLET (CANVAS 2D BLUEPRINT)
   ========================================================================= */
function render2DPalletCanvas() {
  const canvas1 = document.getElementById('canvasTier1');
  const canvas2 = document.getElementById('canvasTier2');
  if (!canvas1 || !canvas2 || !AppState.palletResult) return;

  const pat = AppState.palletResult;
  const pL = pat.palletConfig.length;
  const pW = pat.palletConfig.width;

  drawTierOnCanvas(canvas1, pat.tier1Boxes, pL, pW, 'Lớp 1 (Tầng Lẻ)');
  drawTierOnCanvas(canvas2, pat.tier2Boxes, pL, pW, 'Lớp 2 (Tầng Chẵn - Khóa Kiện)');
}

function drawTierOnCanvas(canvas, boxes, pL, pW, title) {
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;

  ctx.clearRect(0, 0, w, h);

  // Tỷ lệ phóng x / y
  const pad = 24;
  const drawW = w - 2 * pad;
  const drawH = h - 2 * pad;
  const scale = Math.min(drawW / pL, drawH / pW);

  const startX = pad + (drawW - pL * scale) / 2;
  const startY = pad + (drawH - pW * scale) / 2;

  // Vẽ nền Pallet
  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(startX, startY, pL * scale, pW * scale);
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 2;
  ctx.strokeRect(startX, startY, pL * scale, pW * scale);

  // Vẽ các thùng
  boxes.forEach((b, idx) => {
    const bx = startX + b.x * scale;
    const by = startY + b.y * scale;
    const bw = b.w * scale;
    const bh = b.h * scale;

    ctx.fillStyle = b.rotated ? '#bae6fd' : '#fed7aa';
    ctx.fillRect(bx, by, bw, bh);

    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 1;
    ctx.strokeRect(bx, by, bw, bh);

    // Đánh số thùng
    ctx.fillStyle = '#0f172a';
    ctx.font = '10px -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${idx + 1}`, bx + bw / 2, by + bh / 2);
  });

  // Tiêu đề
  ctx.fillStyle = '#1e293b';
  ctx.font = 'bold 11px -apple-system, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(title, pad, 15);
  ctx.textAlign = 'right';
  ctx.font = '10px -apple-system, sans-serif';
  ctx.fillText(`${pL}x${pW}mm`, w - pad, 15);
}

/* =========================================================================
   7. BẢNG SPEC ĐÓNG GÓI CHUẨN (PACKAGING SPECIFICATION SHEET)
   ========================================================================= */
function updateSpecSheetUI() {
  const bagR = AppState.bagResult;
  const cartonR = AppState.cartonResult;
  const palletR = AppState.palletResult;

  if (!bagR || !cartonR || !palletR) return;

  const spec = CartonOptimizer.generateCartonSpec(cartonR, bagR, AppState.order);
  if (!spec) return;

  // Header
  document.getElementById('specOrderName').textContent = spec.orderName;
  document.getElementById('specCodeText').textContent = spec.specCode;
  document.getElementById('specDateText').textContent = spec.createdAt;

  // Bag section
  const currentFruit = getAllFruits().find(f => f.id === AppState.bag.presetId);
  const specFruitEl = document.getElementById('specFruitName');
  if (specFruitEl) {
    specFruitEl.textContent = currentFruit ? `${currentFruit.name}` : 'Trái cây đông lạnh IQF';
  }
  document.getElementById('specBagType').textContent = spec.bagInfo.typeText;
  document.getElementById('specBagNetWeight').textContent = `${spec.bagInfo.netWeightPerBag} g`;
  document.getElementById('specBagGrossWeight').textContent = `${spec.bagInfo.grossWeightPerBag} g`;
  document.getElementById('specBagFilledDims').textContent = spec.bagInfo.filledDimensions;

  // Hiển thị ảnh chụp túi đứng thực tế trên Spec Sheet
  const specPhotoWrapper = document.getElementById('specBagPhotoWrapper');
  const specPhotoImg = document.getElementById('specBagPhotoImg');
  if (specPhotoWrapper && specPhotoImg) {
    if (AppState.bag.photoUrl) {
      specPhotoImg.src = AppState.bag.photoUrl;
      specPhotoWrapper.classList.remove('hidden');
    } else {
      specPhotoWrapper.classList.add('hidden');
    }
  }

  // Carton section
  document.getElementById('specCartonName').textContent = `${spec.cartonInfo.cartonName} (${spec.cartonInfo.cartonId})`;
  document.getElementById('specCartonInnerDims').textContent = spec.cartonInfo.innerDimensions;
  document.getElementById('specCartonOuterDims').textContent = spec.cartonInfo.outerDimensions;
  document.getElementById('specCartonBagsPerBox').textContent = `${spec.packingRule.totalBagsPerCarton} túi/thùng`;
  document.getElementById('specCartonMatrix').textContent = `${spec.packingRule.matrix} (${spec.packingRule.orientationName})`;
  document.getElementById('specCartonNetWeight').textContent = `${spec.weights.netWeightKg} kg`;
  document.getElementById('specCartonGrossWeight').textContent = `${spec.weights.grossWeightKg} kg`;
  document.getElementById('specCartonCbm').textContent = `${spec.cartonInfo.cbm} m³`;

  // Pallet section
  document.getElementById('specPalletType').textContent = palletR.palletConfig.name;
  document.getElementById('specPalletBoxesPerTier').textContent = `${palletR.boxesPerTier} thùng`;
  document.getElementById('specPalletTiers').textContent = `${palletR.tiers} tầng`;
  document.getElementById('specPalletTotalBoxes').textContent = `${palletR.totalCartons} thùng`;
  document.getElementById('specPalletTotalBags').textContent = `${palletR.totalBags.toLocaleString('vi-VN')} túi`;
  document.getElementById('specPalletTotalWeight').textContent = `${palletR.totalGrossWeight} kg`;
  document.getElementById('specPalletTotalHeight').textContent = `${palletR.totalHeight} mm`;
  document.getElementById('specPalletAreaFootprint').textContent = `${palletR.areaUtilization}%`;
}

/* =========================================================================
   8. SỰ KIỆN GIAO DIỆN & TƯƠNG TÁC (EVENT LISTENERS)
   ========================================================================= */
function bindUIEvents() {
  // --- 1. Chuyển đổi Tabs Navigation ---
  const tabButtons = document.querySelectorAll('[data-tab-target]');
  tabButtons.forEach(btn => {
    btn.addEventListener('click', () => {
      const targetId = btn.getAttribute('data-tab-target');
      document.querySelectorAll('.tab-content-panel').forEach(panel => panel.classList.add('hidden'));
      document.querySelectorAll('[data-tab-target]').forEach(b => {
        b.classList.remove('border-blue-600', 'text-blue-600', 'font-semibold');
        b.classList.add('border-transparent', 'text-slate-500');
      });

      const targetPanel = document.getElementById(targetId);
      if (targetPanel) targetPanel.classList.remove('hidden');

      btn.classList.add('border-blue-600', 'text-blue-600', 'font-semibold');
      btn.classList.remove('border-transparent', 'text-slate-500');

      // Trigger resize camera khi mở tab 3D
      if (AppState.visualizer) AppState.visualizer.handleResize();
      if (AppState.bagVisualizer) {
        AppState.bagVisualizer.handleResize();
        if (targetId === 'tabBag') runBagCalculation();
      }
      if (targetId === 'tabSpecSheet') updateSpecSheetUI();
      if (targetId === 'tabCartonManager') renderCartonManagerTable();
      if (targetId === 'tabProjects' && window.ProjectsArchive) window.ProjectsArchive.refresh();
    });
  });

  // --- 2. Sự kiện Bước 1: Túi ---
  // Chọn Loại túi
  const bagTypeRadios = document.querySelectorAll('input[name="bagTypeRadio"]');
  bagTypeRadios.forEach(radio => {
    radio.addEventListener('change', (e) => {
      AppState.bag.typeId = e.target.value;
      const typeDef = APP_CONFIG.BAG_TYPES[e.target.value.toUpperCase()];
      if (typeDef) {
        document.getElementById('bagWidthInput').value = typeDef.defaultParams.width;
        document.getElementById('bagHeightInput').value = typeDef.defaultParams.height;
        document.getElementById('bagGussetInput').value = typeDef.defaultParams.gusset;
        document.getElementById('bagTareInput').value = typeDef.defaultParams.tareWeight;

        AppState.bag.flatWidth = typeDef.defaultParams.width;
        AppState.bag.flatHeight = typeDef.defaultParams.height;
        AppState.bag.gusset = typeDef.defaultParams.gusset;
        AppState.bag.tareWeight = typeDef.defaultParams.tareWeight;

        // Ẩn hiện ô Đáy xếp gusset nếu không phải Doypack
        const gussetContainer = document.getElementById('gussetInputContainer');
        if (gussetContainer) {
          gussetContainer.style.display = (e.target.value === 'doypack_zipper') ? 'block' : 'none';
        }
      }
      runAllCalculations();
    });
  });

  // Chọn Mặt hàng Trái Cây Đông Lạnh Preset
  const densitySelect = document.getElementById('densityPresetSelect');
  if (densitySelect) {
    densitySelect.addEventListener('change', (e) => {
      AppState.bag.presetId = e.target.value;
      const allFruits = getAllFruits();
      const fruit = allFruits.find(p => p.id === e.target.value);
      if (fruit) {
        if (fruit.id !== 'custom') {
          document.getElementById('productDensityInput').value = fruit.density;
          AppState.bag.density = fruit.density;
        }
        updateFruitInfoCard(fruit);
      }
      runAllCalculations();
    });
  }

  // Mở / Đóng Modal Thêm Mặt Hàng Trái Cây Mới
  document.getElementById('btnOpenAddFruitModal')?.addEventListener('click', () => {
    document.getElementById('modalAddFruit')?.classList.remove('hidden');
    document.getElementById('newFruitNameInput')?.focus();
  });

  document.getElementById('btnCloseAddFruitModal')?.addEventListener('click', () => {
    document.getElementById('modalAddFruit')?.classList.add('hidden');
  });

  // Lưu Mặt Hàng Trái Cây Mới
  document.getElementById('btnSaveNewFruit')?.addEventListener('click', () => {
    const name = document.getElementById('newFruitNameInput')?.value.trim();
    const cutSize = document.getElementById('newFruitCutSizeInput')?.value.trim() || 'Tạo hình tự do';
    const density = parseFloat(document.getElementById('newFruitDensityInput')?.value) || 0.55;
    const note = document.getElementById('newFruitNoteInput')?.value.trim() || 'Trái cây đông lạnh IQF bổ sung.';

    if (!name) {
      alert('Vui lòng nhập tên loại trái cây!');
      return;
    }

    const newFruitId = `custom_fruit_${Date.now()}`;
    const newFruit = {
      id: newFruitId,
      name: `${name} ${cutSize ? `(${cutSize})` : ''}`,
      category: 'Trái Cây Bổ Sung',
      cutSize: cutSize,
      density: density,
      unit: 'g/ml',
      note: note,
      isCustom: true
    };

    AppState.customFruits.push(newFruit);
    saveFruitsList();

    // Chọn ngay loại vừa thêm
    AppState.bag.presetId = newFruitId;
    AppState.bag.density = density;
    document.getElementById('productDensityInput').value = density;

    populateDensityPresets();
    runAllCalculations();

    // Đóng modal & reset form
    document.getElementById('modalAddFruit')?.classList.add('hidden');
    document.getElementById('newFruitNameInput').value = '';
    document.getElementById('newFruitCutSizeInput').value = '';
    document.getElementById('newFruitDensityInput').value = '0.55';
    document.getElementById('newFruitNoteInput').value = '';

    showToast(`Đã thêm mặt hàng "${newFruit.name}" thành công!`, 'success');
  });

  // Xóa Mặt Hàng Trái Cây Tự Thêm Hiện Tại
  document.getElementById('btnDeleteCurrentFruit')?.addEventListener('click', () => {
    const curId = AppState.bag.presetId;
    const fruit = AppState.customFruits.find(f => f.id === curId);
    if (!fruit) return;

    if (confirm(`Bạn có chắc muốn xóa mặt hàng "${fruit.name}" khỏi danh mục?`)) {
      AppState.customFruits = AppState.customFruits.filter(f => f.id !== curId);
      saveFruitsList();

      // Reset về Xoài đông lạnh 20x20mm
      AppState.bag.presetId = 'mango_iqf_20x20';
      const defFruit = APP_CONFIG.DENSITY_PRESETS[0];
      AppState.bag.density = defFruit.density;
      document.getElementById('productDensityInput').value = defFruit.density;

      populateDensityPresets();
      runAllCalculations();
      showToast('Đã xóa mặt hàng thành công!', 'info');
    }
  });

  // Thay đổi input tỉ trọng tay
  document.getElementById('productDensityInput')?.addEventListener('input', (e) => {
    AppState.bag.density = parseFloat(e.target.value) || 0.5;
    runAllCalculations();
  });

  // Thay đổi khối lượng tịnh
  document.getElementById('bagNetWeightInput')?.addEventListener('input', (e) => {
    AppState.bag.netWeight = parseFloat(e.target.value) || 250;
    runAllCalculations();
  });

  // Kích thước túi phẳng
  document.getElementById('bagWidthInput')?.addEventListener('input', (e) => {
    AppState.bag.flatWidth = parseFloat(e.target.value) || 160;
    runAllCalculations();
  });
  document.getElementById('bagHeightInput')?.addEventListener('input', (e) => {
    AppState.bag.flatHeight = parseFloat(e.target.value) || 240;
    runAllCalculations();
  });
  document.getElementById('bagGussetInput')?.addEventListener('input', (e) => {
    AppState.bag.gusset = parseFloat(e.target.value) || 0;
    runAllCalculations();
  });
  document.getElementById('bagTareInput')?.addEventListener('input', (e) => {
    AppState.bag.tareWeight = parseFloat(e.target.value) || 10;
    runAllCalculations();
  });

  // Nút Tự động Gợi ý kích thước túi
  document.getElementById('btnSuggestBagSize')?.addEventListener('click', () => {
    const sug = BagCalculator.suggestBagSize(AppState.bag.netWeight, AppState.bag.density, AppState.bag.typeId);
    document.getElementById('bagWidthInput').value = sug.width;
    document.getElementById('bagHeightInput').value = sug.height;
    if (sug.gusset > 0 && document.getElementById('bagGussetInput')) {
      document.getElementById('bagGussetInput').value = sug.gusset;
    }
    AppState.bag.flatWidth = sug.width;
    AppState.bag.flatHeight = sug.height;
    AppState.bag.gusset = sug.gusset;
    runAllCalculations();
    showToast(`Đã áp dụng kích thước gợi ý: ${sug.width}x${sug.height}mm!`, 'success');
  });

  // Toggle Override kích thước phồng thực tế
  const overrideCheckbox = document.getElementById('overrideFilledCheckbox');
  if (overrideCheckbox) {
    overrideCheckbox.addEventListener('change', (e) => {
      // Bỏ tick => quay về kích thước ước tính tự động
      AppState.bag.customFilled.enabled = e.target.checked;
      runAllCalculations();
    });
  }

  // Ô kích thước thực tế luôn cho phép nhập: gõ vào là tự bật chế độ "Nhập tay từ mẫu đo"
  ['actualLengthInput', 'actualWidthInput', 'actualThicknessInput'].forEach(id => {
    document.getElementById(id)?.addEventListener('input', () => {
      if (!AppState.bag.customFilled.enabled) {
        AppState.bag.customFilled.enabled = true;
        if (overrideCheckbox) overrideCheckbox.checked = true;
      }
      runAllCalculations();
    });
  });

  // Tải ảnh chụp túi đứng thực tế
  const bagPhotoInput = document.getElementById('bagPhotoFileInput');
  bagPhotoInput?.addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      alert('Vui lòng chọn file hình ảnh (JPG, PNG, WebP)!');
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      const dataUrl = event.target.result;
      AppState.bag.photoUrl = dataUrl;
      renderBagPhotoUI(dataUrl, file.name);
      updateSpecSheetUI();
      showToast('Đã tải ảnh chụp đứng của túi thành công!', 'success');
    };
    reader.readAsDataURL(file);
  });

  // Xóa ảnh chụp túi đứng
  document.getElementById('btnRemoveBagPhoto')?.addEventListener('click', () => {
    AppState.bag.photoUrl = null;
    const input = document.getElementById('bagPhotoFileInput');
    if (input) input.value = '';
    renderBagPhotoUI(null);
    updateSpecSheetUI();
    showToast('Đã xóa ảnh túi.', 'info');
  });

  // --- 3. Sự kiện Bước 2: Thùng Carton ---
  // Chuyển chế độ: Thùng sẵn có vs Tự chỉnh size tùy ý
  const btnModePreset = document.getElementById('btnModePresetCarton');
  const btnModeCustom = document.getElementById('btnModeCustomCarton');
  const presetContainer = document.getElementById('presetCartonContainer');
  const customContainer = document.getElementById('customCartonContainer');

  btnModePreset?.addEventListener('click', () => {
    AppState.carton.mode = 'preset';
    btnModePreset.className = 'py-1 px-2.5 rounded-md font-bold transition bg-white text-blue-600 shadow-sm';
    btnModeCustom.className = 'py-1 px-2.5 rounded-md font-medium transition text-slate-600 hover:text-slate-900';
    presetContainer?.classList.remove('hidden');
    customContainer?.classList.add('hidden');
    runCartonCalculation();
    runPalletCalculation();
    updateSpecSheetUI();
  });

  btnModeCustom?.addEventListener('click', () => {
    AppState.carton.mode = 'custom';
    btnModeCustom.className = 'py-1 px-2.5 rounded-md font-bold transition bg-white text-blue-600 shadow-sm';
    btnModePreset.className = 'py-1 px-2.5 rounded-md font-medium transition text-slate-600 hover:text-slate-900';
    presetContainer?.classList.add('hidden');
    customContainer?.classList.remove('hidden');
    runCartonCalculation();
    runPalletCalculation();
    updateSpecSheetUI();
  });

  // Nút lấy kích thước thùng có sẵn hiện tại để tùy chỉnh
  document.getElementById('btnEditThisPresetCarton')?.addEventListener('click', () => {
    const curCarton = AppState.carton.cartonList.find(c => c.id === AppState.carton.selectedCartonId) || AppState.carton.cartonList[0];
    if (curCarton) {
      AppState.carton.customCarton.innerLength = curCarton.innerLength;
      AppState.carton.customCarton.innerWidth = curCarton.innerWidth;
      AppState.carton.customCarton.innerHeight = curCarton.innerHeight;
      AppState.carton.customCarton.outerLength = curCarton.outerLength;
      AppState.carton.customCarton.outerWidth = curCarton.outerWidth;
      AppState.carton.customCarton.outerHeight = curCarton.outerHeight;
      AppState.carton.customCarton.maxWeight = curCarton.maxWeight;
      AppState.carton.customCarton.tareWeight = curCarton.tareWeight;
      AppState.carton.customCarton.name = `Tùy biến từ ${curCarton.name}`;

      // Chuyển sang custom mode
      btnModeCustom?.click();
      showToast('Đã sao chép kích thước sang chế độ tự chỉnh!', 'info');
    }
  });

  // Lắng nghe thay đổi kích thước thùng tùy chỉnh
  const updateCustomCartonFromInputs = () => {
    const inL = parseInt(document.getElementById('customInnerLengthInput')?.value) || 400;
    const inW = parseInt(document.getElementById('customInnerWidthInput')?.value) || 300;
    const inH = parseInt(document.getElementById('customInnerHeightInput')?.value) || 250;
    const thickness = parseInt(document.getElementById('customBoardTypeSelect')?.value) || 15;
    const maxW = parseFloat(document.getElementById('customMaxWeightInput')?.value) || 20;
    const tareW = parseFloat(document.getElementById('customTareWeightInput')?.value) || 0.6;

    const outL = inL + thickness;
    const outW = inW + thickness;
    const outH = inH + thickness;

    AppState.carton.customCarton.innerLength = inL;
    AppState.carton.customCarton.innerWidth = inW;
    AppState.carton.customCarton.innerHeight = inH;
    AppState.carton.customCarton.outerLength = outL;
    AppState.carton.customCarton.outerWidth = outW;
    AppState.carton.customCarton.outerHeight = outH;
    AppState.carton.customCarton.maxWeight = maxW;
    AppState.carton.customCarton.tareWeight = tareW;
    AppState.carton.customCarton.boardThickness = thickness;
    AppState.carton.customCarton.boardType = thickness === 10 ? '3 Lớp B (+10mm)' : (thickness === 20 ? '7 Lớp (+20mm)' : '5 Lớp BC (+15mm)');

    const outCalc = document.getElementById('customOuterDimsCalc');
    if (outCalc) outCalc.textContent = `${outL} x ${outW} x ${outH} mm`;

    if (AppState.carton.mode === 'custom') {
      runCartonCalculation();
      runPalletCalculation();
      updateSpecSheetUI();
    }
  };

  ['customInnerLengthInput', 'customInnerWidthInput', 'customInnerHeightInput', 'customMaxWeightInput', 'customTareWeightInput'].forEach(id => {
    document.getElementById(id)?.addEventListener('input', updateCustomCartonFromInputs);
  });
  document.getElementById('customBoardTypeSelect')?.addEventListener('change', updateCustomCartonFromInputs);

  // Lựa chọn cách xếp túi trong thùng (Đứng trưng bày vs Xếp nằm)
  document.querySelectorAll('.btn-pack-pref').forEach(btn => {
    btn.addEventListener('click', () => {
      const pref = btn.getAttribute('data-pack-pref');
      AppState.carton.packingPreference = pref;

      document.querySelectorAll('.btn-pack-pref').forEach(b => {
        b.classList.remove('bg-white', 'text-blue-600', 'shadow-sm', 'font-bold');
        b.classList.add('text-slate-600', 'font-medium');
      });
      btn.classList.add('bg-white', 'text-blue-600', 'shadow-sm', 'font-bold');
      btn.classList.remove('text-slate-600', 'font-medium');

      runCartonCalculation();
      runPalletCalculation();
      updateSpecSheetUI();
    });
  });

  // Dung sai chiều rộng túi (±40mm) & nén/gập chiều cao túi theo headspace (0..40mm)
  const widthTolSlider = document.getElementById('cartonWidthTolSlider');
  const widthTolVal = document.getElementById('cartonWidthTolVal');
  if (widthTolSlider) {
    widthTolSlider.addEventListener('input', (e) => {
      const v = parseInt(e.target.value, 10) || 0;
      AppState.carton.tolerance.widthOffsetMm = v;
      if (widthTolVal) widthTolVal.textContent = `${v > 0 ? '+' : ''}${v} mm`;
      runCartonCalculation();
      runPalletCalculation();
      updateSpecSheetUI();
    });
  }

  const heightCompSlider = document.getElementById('cartonHeightCompSlider');
  const heightCompVal = document.getElementById('cartonHeightCompVal');
  if (heightCompSlider) {
    heightCompSlider.addEventListener('input', (e) => {
      const v = parseInt(e.target.value, 10) || 0;
      AppState.carton.tolerance.heightCompressMm = v;
      if (heightCompVal) heightCompVal.textContent = v > 0 ? `-${v} mm` : '0 mm';
      runCartonCalculation();
      runPalletCalculation();
      updateSpecSheetUI();
    });
  }

  const autoFlexCb = document.getElementById('cartonAutoFlexCheckbox');
  if (autoFlexCb) {
    autoFlexCb.addEventListener('change', (e) => {
      AppState.carton.tolerance.autoFlex = Boolean(e.target.checked);
      runCartonCalculation();
      runPalletCalculation();
      updateSpecSheetUI();
    });
  }

  // Nút Tự động tính kích thước thùng vừa khít cho số túi hiện tại
  document.getElementById('btnAutoFitCartonSize')?.addEventListener('click', () => {
    if (!AppState.bagResult) return;
    const thickness = parseInt(document.getElementById('customBoardTypeSelect')?.value) || 15;
    const targetBags = parseInt(document.getElementById('targetBagsInput')?.value) || AppState.carton.targetBags;
    const pref = AppState.carton.packingPreference || 'all';

    const suggested = CartonOptimizer.suggestCartonDimensions(AppState.bagResult, targetBags, thickness, pref, AppState.carton.tolerance);
    if (suggested) {
      document.getElementById('customInnerLengthInput').value = suggested.innerLength;
      document.getElementById('customInnerWidthInput').value = suggested.innerWidth;
      document.getElementById('customInnerHeightInput').value = suggested.innerHeight;

      updateCustomCartonFromInputs();
      const rowInfo = suggested.ny === 1 ? '1 hàng dọc' : `${suggested.ny} hàng dọc`;
      showToast(`Đã tính size vừa khít: ${suggested.innerLength}×${suggested.innerWidth}×${suggested.innerHeight}mm (${suggested.nx}×${suggested.ny}×${suggested.nz} túi • ${rowInfo})!`, 'success');
    }
  });

  // Nút Lưu kích thước thùng tùy chỉnh này vào danh mục thùng của xưởng
  document.getElementById('btnSaveCustomCartonToList')?.addEventListener('click', () => {
    const inL = AppState.carton.customCarton.innerLength;
    const inW = AppState.carton.customCarton.innerWidth;
    const inH = AppState.carton.customCarton.innerHeight;
    const defaultName = `Thùng ${inL}x${inW}x${inH}mm (${AppState.carton.targetBags} túi)`;
    const name = prompt('Nhập tên đặt cho thùng carton mới này:', defaultName);
    if (!name) return;

    const newCartonId = `CT-U${Date.now().toString().slice(-4)}`;
    const newCarton = {
      id: newCartonId,
      name: name,
      innerLength: inL,
      innerWidth: inW,
      innerHeight: inH,
      outerLength: AppState.carton.customCarton.outerLength,
      outerWidth: AppState.carton.customCarton.outerWidth,
      outerHeight: AppState.carton.customCarton.outerHeight,
      boardType: AppState.carton.customCarton.boardType,
      tareWeight: AppState.carton.customCarton.tareWeight,
      maxWeight: AppState.carton.customCarton.maxWeight,
      cost: 12500,
      notes: 'Thùng tự thiết kế từ đơn hàng mới'
    };

    AppState.carton.cartonList.push(newCarton);
    saveCartonsList();

    // Chọn thùng này trong danh sách
    AppState.carton.selectedCartonId = newCartonId;
    populateCartonDropdown();
    renderCartonManagerTable();

    // Chuyển sang preset mode để dùng thùng này
    btnModePreset?.click();
    showToast(`Đã lưu "${name}" vào kho thùng thành công!`, 'success');
  });

  // Đổi số túi cần đóng
  document.getElementById('targetBagsInput')?.addEventListener('input', (e) => {
    AppState.carton.targetBags = parseInt(e.target.value) || 20;
    runCartonCalculation();
    runPalletCalculation();
    updateSpecSheetUI();
  });

  // Đổi thùng được chọn
  document.getElementById('cartonSelect')?.addEventListener('change', (e) => {
    AppState.carton.selectedCartonId = e.target.value;
    runCartonCalculation();
    runPalletCalculation();
    updateSpecSheetUI();
  });

  // Nút áp dụng thùng tối ưu được gợi ý
  document.getElementById('btnApplyOptimalCarton')?.addEventListener('click', () => {
    if (AppState.carton.optimalSearchResult && AppState.carton.optimalSearchResult.bestCartonResult) {
      const bestId = AppState.carton.optimalSearchResult.bestCartonResult.carton.id;
      AppState.carton.selectedCartonId = bestId;
      document.getElementById('cartonSelect').value = bestId;
      runCartonCalculation();
      runPalletCalculation();
      updateSpecSheetUI();
      showToast('Đã áp dụng thùng tối ưu nhất!', 'success');
    }
  });

  // Nút Chốt Thùng & Chuyển sang Pallet
  document.getElementById('btnProceedToPallet')?.addEventListener('click', () => {
    if (!AppState.cartonResult || !AppState.cartonResult.isFit) {
      showToast('Thùng hiện tại chưa vừa hoặc quá tải! Vui lòng chọn thùng vừa trước.', 'error');
      return;
    }
    // Chuyển sang Tab Pallet
    document.querySelector('[data-tab-target="tabPallet"]').click();
  });

  // --- 4. Sự kiện Bước 3: Pallet ---
  // Chọn loại pallet cố định hoặc tự chỉnh size tùy ý
  const customPalletBox = document.getElementById('customPalletInputsContainer');
  const palletTypeRadios = document.querySelectorAll('input[name="palletTypeRadio"]');
  palletTypeRadios.forEach(radio => {
    radio.addEventListener('change', (e) => {
      AppState.pallet.palletTypeId = e.target.value;
      AppState.pallet.selectedPatternId = null; // reset selection để chọn best fit
      if (customPalletBox) {
        customPalletBox.classList.toggle('hidden', e.target.value !== 'pallet_custom');
      }
      runPalletCalculation();
      updateSpecSheetUI();
    });
  });

  // Thay đổi thông số Pallet tùy chỉnh
  ['customPalletLengthInput', 'customPalletWidthInput', 'customPalletBaseHeightInput', 'customPalletWeightInput'].forEach(id => {
    document.getElementById(id)?.addEventListener('input', () => {
      AppState.pallet.selectedPatternId = null;
      runPalletCalculation();
      updateSpecSheetUI();
    });
  });

  // Nút chọn nhanh kích thước Pallet tùy chỉnh phổ biến (1100x1100, 1200x1200, 1000x1000)
  document.querySelectorAll('.btn-pallet-quick-size').forEach(btn => {
    btn.addEventListener('click', () => {
      const pL = parseInt(btn.getAttribute('data-pl'), 10) || 1100;
      const pW = parseInt(btn.getAttribute('data-pw'), 10) || 1100;
      const lIn = document.getElementById('customPalletLengthInput');
      const wIn = document.getElementById('customPalletWidthInput');
      if (lIn) lIn.value = pL;
      if (wIn) wIn.value = pW;
      AppState.pallet.selectedPatternId = null;
      runPalletCalculation();
      updateSpecSheetUI();
    });
  });

  // Giới hạn chiều cao & tải trọng pallet
  ['palletMaxHeightInput', 'palletMaxWeightInput', 'palletMaxOverhangInput'].forEach(id => {
    document.getElementById(id)?.addEventListener('input', () => {
      runPalletCalculation();
      updateSpecSheetUI();
    });
  });

  // Thanh trượt xem từng lớp (Layer slider)
  const tierSlider = document.getElementById('palletTierSlider');
  if (tierSlider) {
    tierSlider.addEventListener('input', (e) => {
      const val = parseInt(e.target.value);
      AppState.pallet.currentTierFilter = val;
      document.getElementById('palletTierSliderVal').textContent = `${val} / ${AppState.palletResult?.tiers || val}`;
      if (AppState.visualizer && AppState.palletResult) {
        AppState.visualizer.renderPallet(AppState.palletResult, val);
      }
    });
  }

  // Camera buttons (Pallet, Carton & Bag)
  document.querySelectorAll('[data-camera-view]').forEach(btn => {
    btn.addEventListener('click', () => {
      const target = btn.getAttribute('data-camera-target'); // 'pallet' | 'carton' | 'bag'
      const view = btn.getAttribute('data-camera-view');     // 'iso' | 'top' | 'front' | 'side' | 'back' | 'bottom'
      if (target === 'bag') {
        if (AppState.bagVisualizer) AppState.bagVisualizer.setCameraView(view);
      } else if (AppState.visualizer) {
        AppState.visualizer.setCameraView(target, view);
      }
    });
  });

  // Nút bật/tắt X-Ray vỏ túi 3D
  const btnBagXRay = document.getElementById('btnBagXRayToggle');
  if (btnBagXRay) {
    btnBagXRay.addEventListener('click', () => {
      if (!AppState.bagVisualizer) return;
      const isXRay = AppState.bagVisualizer.toggleXRay();
      btnBagXRay.classList.toggle('active', isXRay);
      btnBagXRay.textContent = isXRay ? 'X-Ray' : 'Màng Đục';
    });
  }

  // Nút chuyển chế độ Bản Trải Khuôn Bế (Dieline)
  const btnBagDieline = document.getElementById('btnBagDielineToggle');
  if (btnBagDieline) {
    btnBagDieline.addEventListener('click', () => {
      if (!AppState.bagVisualizer) return;
      const isDieline = AppState.bagVisualizer.toggleDieline();
      btnBagDieline.classList.toggle('active', isDieline);
      btnBagDieline.textContent = isDieline ? '📦 Xem 3D' : '📐 Dieline';
    });
  }

  // Chụp ảnh 3D Túi
  document.getElementById('btnBagSnapshot')?.addEventListener('click', () => {
    if (AppState.bagVisualizer) {
      const dataUrl = AppState.bagVisualizer.captureSnapshot();
      if (dataUrl) {
        const a = document.createElement('a');
        a.href = dataUrl;
        a.download = `Bag_3D_${AppState.bag.typeId}_${Date.now()}.png`;
        a.click();
        showToast('Đã chụp và tải ảnh 3D Túi thành công!', 'success');
      }
    }
  });

  // Snapshot Pallet 3D
  document.getElementById('btnPalletSnapshot')?.addEventListener('click', () => {
    if (AppState.visualizer) {
      const dataUrl = AppState.visualizer.captureSnapshot('pallet');
      if (dataUrl) {
        const a = document.createElement('a');
        a.href = dataUrl;
        a.download = `Pallet_Simulation_${Date.now()}.png`;
        a.click();
        showToast('Đã chụp và tải ảnh 3D Pallet thành công!', 'success');
      }
    }
  });

  // --- 5. Sự kiện Spec Sheet & Print ---
  document.getElementById('btnPrintSpec')?.addEventListener('click', () => {
    window.print();
  });

  document.getElementById('btnCopySpecText')?.addEventListener('click', () => {
    copySpecToClipboard();
  });

  document.getElementById('btnExportJson')?.addEventListener('click', () => {
    exportStateToJson();
  });

  // Đổi thông tin đơn hàng
  document.getElementById('orderNameInput')?.addEventListener('input', (e) => {
    AppState.order.name = e.target.value;
    updateSpecSheetUI();
  });
  document.getElementById('orderCodeInput')?.addEventListener('input', (e) => {
    AppState.order.code = e.target.value;
    updateSpecSheetUI();
  });

  // --- 6. Quản lý danh mục thùng ---
  document.getElementById('btnResetCartons')?.addEventListener('click', resetDefaultCartons);
  document.getElementById('btnAddNewCarton')?.addEventListener('click', handleAddNewCarton);
}

/* =========================================================================
   9. QUẢN LÝ THÙNG CARTON (TABLE MANAGER)
   ========================================================================= */
function renderCartonManagerTable() {
  const tbody = document.getElementById('cartonManagerTableBody');
  if (!tbody) return;

  tbody.innerHTML = '';
  AppState.carton.cartonList.forEach((c, idx) => {
    const tr = document.createElement('tr');
    tr.className = 'border-b border-slate-100 hover:bg-slate-50';
    tr.innerHTML = `
      <td class="p-3 font-semibold text-slate-800">${c.name}</td>
      <td class="p-3 font-mono text-xs text-blue-600">${c.id}</td>
      <td class="p-3">${c.innerLength} x ${c.innerWidth} x ${c.innerHeight}</td>
      <td class="p-3">${c.outerLength} x ${c.outerWidth} x ${c.outerHeight}</td>
      <td class="p-3 text-slate-500">${c.boardType}</td>
      <td class="p-3 font-medium">${c.maxWeight} kg</td>
      <td class="p-3 text-right">
        <button onclick="deleteCarton('${c.id}')" class="text-red-500 hover:text-red-700 text-xs px-2 py-1 rounded hover:bg-red-50 transition">Xóa</button>
      </td>
    `;
    tbody.appendChild(tr);
  });
}

function handleAddNewCarton() {
  const name = prompt('Nhập Tên Thùng mới (ví dụ: Thùng C7 - May Mặc):');
  if (!name) return;

  const id = `CT-U${Date.now().toString().slice(-4)}`;
  const iL = parseInt(prompt('Chiều DÀI lọt lòng (mm):', '450')) || 450;
  const iW = parseInt(prompt('Chiều RỘNG lọt lòng (mm):', '300')) || 300;
  const iH = parseInt(prompt('Chiều CAO lọt lòng (mm):', '250')) || 250;
  const maxW = parseFloat(prompt('Tải trọng chịu lực tối đa (kg):', '20')) || 20;

  const newCarton = {
    id,
    name,
    innerLength: iL,
    innerWidth: iW,
    innerHeight: iH,
    outerLength: iL + 15,
    outerWidth: iW + 15,
    outerHeight: iH + 15,
    boardType: '5 Lớp BC',
    tareWeight: 0.65,
    maxWeight: maxW,
    cost: 12000,
    notes: 'Thùng do người dùng thêm mới'
  };

  AppState.carton.cartonList.push(newCarton);
  saveCartonsList();
  populateCartonDropdown();
  renderCartonManagerTable();
  showToast(`Đã thêm thùng "${name}" thành công!`, 'success');
}

window.deleteCarton = function(cartonId) {
  if (AppState.carton.cartonList.length <= 1) {
    alert('Không thể xóa thùng duy nhất còn lại!');
    return;
  }
  if (confirm(`Bạn có chắc muốn xóa thùng mã ${cartonId}?`)) {
    AppState.carton.cartonList = AppState.carton.cartonList.filter(c => c.id !== cartonId);
    saveCartonsList();
    populateCartonDropdown();
    renderCartonManagerTable();
    runCartonCalculation();
    showToast('Đã xóa thùng thành công!', 'info');
  }
};

/* =========================================================================
   10. TIỆN ÍCH COPY & EXPORT
   ========================================================================= */
function copySpecToClipboard() {
  const bag = AppState.bagResult;
  const carton = AppState.cartonResult;
  const pallet = AppState.palletResult;

  if (!bag || !carton || !pallet) return;

  const text = `
=== QUY CÁCH ĐÓNG GÓI TIÊU CHUẨN (PACKAGING SPECIFICATION) ===
Đơn hàng: ${AppState.order.name} (Mã: ${AppState.order.code})
Ngày tạo: ${new Date().toLocaleDateString('vi-VN')}

1. QUY CÁCH TÚI SẢN PHẨM:
- Loại túi: ${APP_CONFIG.BAG_TYPES[bag.bagTypeId.toUpperCase()]?.name}
- Kích thước phẳng: ${AppState.bag.flatWidth} x ${AppState.bag.flatHeight} mm ${AppState.bag.gusset ? `(Đáy bung: ${AppState.bag.gusset}mm)` : ''}
- Khối lượng tịnh: ${bag.weights.netWeightPerBag} g | Cả bì: ${bag.weights.grossWeightPerBagGram} g
- Kích thước phồng đóng gói: ${bag.actualFilled.length} x ${bag.actualFilled.width} x ${bag.actualFilled.thickness} mm

2. QUY CÁCH THÙNG CARTON:
- Thùng: ${carton.carton.name} (${carton.carton.id})
- Kích thước lọt lòng: ${carton.carton.innerLength} x ${carton.carton.innerWidth} x ${carton.carton.innerHeight} mm
- Kích thước phủ bì: ${carton.carton.outerLength} x ${carton.carton.outerWidth} x ${carton.carton.outerHeight} mm
- Số túi / thùng: ${carton.actualBags} túi
- Cách sắp xếp: ${carton.nx} dài x ${carton.ny} rộng x ${carton.nz} lớp (${carton.orientation.name})
- Khối lượng tịnh thùng: ${carton.weights.netWeightTotalKg} kg | Cả bì: ${carton.weights.grossWeightTotalKg} kg
- Thể tích thùng (CBM): ${carton.cbm} m³

3. QUY CÁCH PALLET:
- Loại Pallet: ${pallet.palletConfig.name}
- Số thùng mỗi lớp: ${pallet.boxesPerTier} thùng/lớp
- Số lớp (tầng): ${pallet.tiers} tầng
- TỔNG SỐ THÙNG / PALLET: ${pallet.totalCartons} thùng
- TỔNG SỐ TÚI / PALLET: ${pallet.totalBags.toLocaleString('vi-VN')} túi
- Tổng khối lượng kiện Pallet: ${pallet.totalGrossWeight} kg
- Chiều cao tổng thể: ${pallet.totalHeight} mm
- Hiệu suất phủ sàn: ${pallet.areaUtilization}%
=============================================================
`.trim();

  navigator.clipboard.writeText(text).then(() => {
    showToast('Đã sao chép toàn bộ thông số kỹ thuật vào bộ nhớ tạm!', 'success');
  }).catch(() => {
    prompt('Sao chép nội dung bên dưới:', text);
  });
}

function exportStateToJson() {
  const exportData = {
    order: AppState.order,
    bag: AppState.bag,
    carton: {
      targetBags: AppState.carton.targetBags,
      selectedCartonId: AppState.carton.selectedCartonId
    },
    pallet: {
      palletTypeId: AppState.pallet.palletTypeId,
      maxHeight: AppState.pallet.maxHeight,
      maxWeight: AppState.pallet.maxWeight
    },
    timestamp: new Date().toISOString()
  };

  const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Don_Hang_Packaging_Spec_${AppState.order.code}.json`;
  a.click();
  URL.revokeObjectURL(url);
  showToast('Đã xuất file cấu hình JSON thành công!', 'success');
}

function showToast(message, type = 'info') {
  const toast = document.createElement('div');
  const bg = type === 'success' ? 'bg-emerald-600' : ((type === 'error' || type === 'danger') ? 'bg-red-600' : 'bg-slate-800');
  toast.className = `fixed bottom-5 right-5 z-50 text-white px-4 py-2.5 rounded-lg shadow-xl text-sm font-medium transition-all duration-300 transform translate-y-3 opacity-0 flex items-center gap-2 ${bg}`;
  toast.innerHTML = `<span>${message}</span>`;
  document.body.appendChild(toast);

  setTimeout(() => {
    toast.classList.remove('translate-y-3', 'opacity-0');
  }, 50);

  setTimeout(() => {
    toast.classList.add('translate-y-3', 'opacity-0');
    setTimeout(() => toast.remove(), 300);
  }, 3000);
}

window.showToast = showToast;
window.AppState = AppState;

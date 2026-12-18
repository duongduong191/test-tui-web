/**
 * VISUALIZER3D.JS - Động cơ mô phỏng 3D bằng Three.js cho Thùng Carton & Kiện Pallet
 * Hỗ trợ xoay 360 độ, zoom, xem từng lớp, đổ bóng thực tế và chụp ảnh snapshot.
 */

class Visualizer3D {
  constructor(cartonContainerId, palletContainerId) {
    this.cartonContainer = document.getElementById(cartonContainerId);
    this.palletContainer = document.getElementById(palletContainerId);

    this.cartonScene = null;
    this.cartonCamera = null;
    this.cartonRenderer = null;
    this.cartonControls = null;
    this.cartonGroup = null;

    this.palletScene = null;
    this.palletCamera = null;
    this.palletRenderer = null;
    this.palletControls = null;
    this.palletGroup = null;

    this.currentPalletPattern = null;
    this.maxVisibleTier = 999;

    this.initCartonView();
    this.initPalletView();

    // Lắng nghe resize cửa sổ
    window.addEventListener('resize', () => {
      this.handleResize();
    });
  }

  /* =========================================================================
     1. KHỞI TẠO 3D VIEW CHO THÙNG CARTON
     ========================================================================= */
  initCartonView() {
    if (!this.cartonContainer || typeof THREE === 'undefined') return;

    const width = this.cartonContainer.clientWidth || 600;
    const height = this.cartonContainer.clientHeight || 420;

    // Scene
    this.cartonScene = new THREE.Scene();
    this.cartonScene.background = new THREE.Color(0x0f172a);

    // Camera
    this.cartonCamera = new THREE.PerspectiveCamera(45, width / height, 1, 5000);
    this.cartonCamera.position.set(450, 400, 550);

    // Renderer
    this.cartonRenderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    this.cartonRenderer.setSize(width, height);
    this.cartonRenderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.cartonRenderer.shadowMap.enabled = true;
    this.cartonRenderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.cartonContainer.innerHTML = '';
    this.cartonContainer.appendChild(this.cartonRenderer.domElement);

    // OrbitControls
    if (typeof THREE.OrbitControls !== 'undefined') {
      this.cartonControls = new THREE.OrbitControls(this.cartonCamera, this.cartonRenderer.domElement);
      this.cartonControls.enableDamping = true;
      this.cartonControls.dampingFactor = 0.05;
      this.cartonControls.maxPolarAngle = Math.PI / 2 + 0.1;
    }

    // Lights
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.7);
    this.cartonScene.add(ambientLight);

    const dirLight1 = new THREE.DirectionalLight(0xffffff, 0.8);
    dirLight1.position.set(500, 800, 600);
    dirLight1.castShadow = true;
    this.cartonScene.add(dirLight1);

    const dirLight2 = new THREE.DirectionalLight(0x93c5fd, 0.4);
    dirLight2.position.set(-500, -300, -500);
    this.cartonScene.add(dirLight2);

    // Grid sàn
    const grid = new THREE.GridHelper(1000, 20, 0x334155, 0x1e293b);
    grid.position.y = -1;
    this.cartonScene.add(grid);

    this.cartonGroup = new THREE.Group();
    this.cartonScene.add(this.cartonGroup);

    // Render loop
    const animateCarton = () => {
      requestAnimationFrame(animateCarton);
      if (this.cartonControls) this.cartonControls.update();
      this.cartonRenderer.render(this.cartonScene, this.cartonCamera);
    };
    animateCarton();
  }

  /* =========================================================================
     2. KHỞI TẠO 3D VIEW CHO PALLET
     ========================================================================= */
  initPalletView() {
    if (!this.palletContainer || typeof THREE === 'undefined') return;

    const width = this.palletContainer.clientWidth || 700;
    const height = this.palletContainer.clientHeight || 500;

    // Scene
    this.palletScene = new THREE.Scene();
    this.palletScene.background = new THREE.Color(0x0f172a);

    // Camera
    this.palletCamera = new THREE.PerspectiveCamera(45, width / height, 1, 8000);
    this.palletCamera.position.set(1600, 1500, 1800);

    // Renderer
    this.palletRenderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    this.palletRenderer.setSize(width, height);
    this.palletRenderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.palletRenderer.shadowMap.enabled = true;
    this.palletRenderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.palletContainer.innerHTML = '';
    this.palletContainer.appendChild(this.palletRenderer.domElement);

    // OrbitControls
    if (typeof THREE.OrbitControls !== 'undefined') {
      this.palletControls = new THREE.OrbitControls(this.palletCamera, this.palletRenderer.domElement);
      this.palletControls.enableDamping = true;
      this.palletControls.dampingFactor = 0.05;
      this.palletControls.maxPolarAngle = Math.PI / 2 + 0.15;
    }

    // Lights
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.75);
    this.palletScene.add(ambientLight);

    const dirLight1 = new THREE.DirectionalLight(0xffffff, 0.9);
    dirLight1.position.set(1200, 2000, 1500);
    dirLight1.castShadow = true;
    dirLight1.shadow.mapSize.width = 1024;
    dirLight1.shadow.mapSize.height = 1024;
    this.palletScene.add(dirLight1);

    const dirLight2 = new THREE.DirectionalLight(0x60a5fa, 0.35);
    dirLight2.position.set(-1000, 500, -1000);
    this.palletScene.add(dirLight2);

    // Grid sàn nhà xưởng
    const grid = new THREE.GridHelper(3000, 30, 0x334155, 0x1e293b);
    grid.position.y = 0;
    this.palletScene.add(grid);

    this.palletGroup = new THREE.Group();
    this.palletScene.add(this.palletGroup);

    // Render loop
    const animatePallet = () => {
      requestAnimationFrame(animatePallet);
      if (this.palletControls) this.palletControls.update();
      this.palletRenderer.render(this.palletScene, this.palletCamera);
    };
    animatePallet();
  }

  /* =========================================================================
     3. RENDER MÔ HÌNH THÙNG CARTON VÀ CÁC TÚI 3D THẬT BÊN TRONG
     ========================================================================= */
  getCartonFruitColor(fruitInfo = {}) {
    const key = `${fruitInfo.id || ''} ${fruitInfo.name || ''}`.toLowerCase();
    if (key.includes('dragon') || key.includes('thanh long')) return 0xec4899;
    if (key.includes('avocado') || key.includes('bơ')) return 0x84cc16;
    if (key.includes('pineapple') || key.includes('dứa') || key.includes('thơm')) return 0xfacc15;
    if (key.includes('durian') || key.includes('sầu riêng')) return 0xfde047;
    if (key.includes('passion') || key.includes('chanh dây')) return 0xea580c;
    if (key.includes('banana') || key.includes('chuối')) return 0xfef08a;
    if (key.includes('straw') || key.includes('dâu')) return 0xef4444;
    return 0xf59e0b; // Xoài đông lạnh IQF
  }

  /**
   * Tạo template 3D của đúng loại túi đang chọn ở Tab 1 để nhân bản xếp vào thùng carton
   * Hệ trục chuẩn của túi trước khi xoay: X = Width (W), Y = Height/Length (H), Z = Thickness (T), tâm ở (0,0,0)
   */
  createPouchTemplateForCarton(bagTypeId, W, H, T, fillRatioPct, heightCompressMm, fruitColor) {
    const template = new THREE.Group();
    const halfW = W / 2;
    const halfH = H / 2;
    const halfT = T / 2;
    const hasZipper = (bagTypeId === 'doypack_zipper' || bagTypeId === 'three_side_zipper');
    const sealW = (bagTypeId === 'pillow') ? 0 : Math.min(8, W * 0.06);
    const sealU = (bagTypeId === 'pillow') ? 0 : (sealW / W) * 2;
    const zipFrac = hasZipper ? Math.max(0.68, 1 - Math.min(28, H * 0.14) / H) : 0.94;

    const evalHalfZ = (u, v) => {
      const absU = Math.abs(u);
      if (bagTypeId === 'doypack_zipper') {
        if (absU >= 1 - sealU) return 0.6;
        if (v >= zipFrac) return 0.9;
        const uN = absU / Math.max(0.08, 1 - sealU);
        const vN = v / Math.max(0.1, zipFrac);
        const radU = Math.sqrt(Math.max(0, 1 - Math.pow(uN, 2.2)));
        const profV = Math.pow(1 - vN, 0.68) * (0.9 + 0.2 * Math.sin(vN * Math.PI));
        return Math.max(0.8, halfT * radU * profV);
      }
      if (bagTypeId === 'pillow') {
        if (v <= 0.05 || v >= 0.95) return 0.6;
        const vN = (v - 0.05) / 0.9;
        const radU = Math.sqrt(Math.max(0, 1 - Math.pow(absU, 2.3)));
        return Math.max(0.7, halfT * radU * Math.pow(Math.sin(vN * Math.PI), 0.58));
      }
      // 3 biên / 3 biên zipper
      if (absU >= 1 - sealU || v <= 0.04 || v >= (hasZipper ? zipFrac : 0.96)) return 0.6;
      const uN = absU / Math.max(0.08, 1 - sealU);
      const vN = (v - 0.04) / Math.max(0.1, (hasZipper ? zipFrac : 0.96) - 0.04);
      return Math.max(0.7, halfT * Math.pow(Math.cos(uN * Math.PI * 0.5), 0.72) * Math.pow(Math.sin(vN * Math.PI), 0.62));
    };

    const buildSurface = (side) => {
      const geo = new THREE.PlaneGeometry(W, H, 10, 12);
      const pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const px = pos.getX(i);
        const py = pos.getY(i);
        const u = px / halfW;
        const v = (py + halfH) / H; // [0, 1]
        const z = evalHalfZ(u, v);
        pos.setZ(i, side * z);
      }
      geo.computeVertexNormals();
      return geo;
    };

    // Vỏ màng PA/PE bán trong suốt nhẹ để thấy rõ khối hàng IQF bên trong
    const shellMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      roughness: 0.28,
      metalness: 0.12,
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide
    });
    template.add(new THREE.Mesh(buildSurface(1), shellMat));
    template.add(new THREE.Mesh(buildSurface(-1), shellMat));

    // Khối hàng trái cây IQF bên trong túi (chiều cao tỉ lệ theo % lấp đầy thực tế)
    const usableH = H * (hasZipper ? zipFrac : 0.9) * 0.92;
    const fillFrac = Math.max(0.18, Math.min(1.0, (Number(fillRatioPct) || 75) / 100));
    const prodH = Math.max(12, usableH * fillFrac);
    const prodW = Math.max(16, (W - sealW * 2) * 0.86);
    const prodT = Math.max(8, T * 0.74);

    // Hình khối hàng hơi vát đỉnh (Doypack) hoặc bo nhẹ (các loại túi khác)
    const prodGeo = (bagTypeId === 'doypack_zipper')
      ? new THREE.CylinderGeometry(prodW * 0.36, prodW * 0.48, prodH, 10)
      : new THREE.BoxGeometry(prodW, prodH, prodT);
    if (bagTypeId === 'doypack_zipper') {
      prodGeo.scale(1.0, 1.0, Math.max(0.25, prodT / Math.max(1, prodW)));
    }
    const prodMat = new THREE.MeshStandardMaterial({
      color: fruitColor,
      roughness: 0.55,
      metalness: 0.04
    });
    const prodMesh = new THREE.Mesh(prodGeo, prodMat);
    prodMesh.position.set(0, -halfH + prodH / 2 + (bagTypeId === 'doypack_zipper' ? 3 : 5), 0);
    prodMesh.castShadow = true;
    template.add(prodMesh);

    // Biên hàn nhiệt / đặc trưng từng loại túi
    const sealMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      roughness: 0.45,
      transparent: true,
      opacity: 0.75
    });

    if (bagTypeId !== 'pillow') {
      const sideGeo = new THREE.BoxGeometry(sealW, H, 1.2);
      const leftS = new THREE.Mesh(sideGeo, sealMat);
      leftS.position.set(-halfW + sealW / 2, 0, 0);
      const rightS = new THREE.Mesh(sideGeo, sealMat);
      rightS.position.set(halfW - sealW / 2, 0, 0);
      template.add(leftS, rightS);
    } else {
      // Vây hàn lưng mặt sau cho túi gối (Pillow)
      const finMesh = new THREE.Mesh(new THREE.BoxGeometry(7, H * 0.9, 1.4), sealMat);
      finMesh.position.set(3.5, 0, -halfT * 0.85);
      template.add(finMesh);
    }

    // Thanh khóa Zipper xanh dương nổi bật (cho Doypack Zipper & 3 Biên Zipper)
    if (hasZipper) {
      const zipY = -halfH + H * zipFrac;
      const zipMesh = new THREE.Mesh(
        new THREE.BoxGeometry(Math.max(14, W - sealW * 2), 3.0, 2.8),
        new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.3 })
      );
      zipMesh.position.set(0, zipY, 0);
      template.add(zipMesh);
    }

    // Đáy oval màu xanh nhạt cho Doypack
    if (bagTypeId === 'doypack_zipper') {
      const baseOval = new THREE.Mesh(
        new THREE.CylinderGeometry(prodW * 0.48, prodW * 0.48, 1.6, 14),
        new THREE.MeshStandardMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.55 })
      );
      baseOval.scale.set(1, 1, Math.max(0.25, (T * 0.85) / Math.max(1, prodW)));
      baseOval.position.set(0, -halfH + 1.0, 0);
      template.add(baseOval);
    }

    // Nếu đang áp dụng nén/gập miệng túi (heightCompressMm > 0), vẽ nếp gập miệng phía trên đỉnh túi
    if (heightCompressMm > 0) {
      const foldFlapH = Math.min(heightCompressMm, 36);
      const foldGeo = new THREE.BoxGeometry(W * 0.92, 2.2, Math.min(T * 0.72, foldFlapH * 0.65));
      const foldMat = new THREE.MeshStandardMaterial({
        color: 0xfde047,
        roughness: 0.4,
        transparent: true,
        opacity: 0.85
      });
      const foldFlap = new THREE.Mesh(foldGeo, foldMat);
      foldFlap.position.set(0, halfH - 1.2, halfT * 0.22);
      foldFlap.rotation.x = 0.22;
      template.add(foldFlap);
    }

    return template;
  }

  renderCarton(cartonFitResult, bagResult, fruitInfo = {}) {
    if (!this.cartonGroup) return;

    // Xóa mô hình cũ
    while (this.cartonGroup.children.length > 0) {
      this.cartonGroup.remove(this.cartonGroup.children[0]);
    }

    if (!cartonFitResult) return;

    const { carton, isFit, nx = 1, ny = 1, nz = 1, orientation, packingTolerance } = cartonFitResult;
    const cL = carton.innerLength;
    const cW = carton.innerWidth;
    const cH = carton.innerHeight;

    // 1. Vẽ Vỏ Thùng Carton (Bán trong suốt mờ ảo phong cách X-ray)
    const cartonGeom = new THREE.BoxGeometry(cL, cH, cW);
    const cartonEdges = new THREE.EdgesGeometry(cartonGeom);
    const edgeColor = isFit ? 0x60a5fa : 0xef4444;
    const lineMat = new THREE.LineBasicMaterial({ color: edgeColor, linewidth: 2 });
    const edgeLines = new THREE.LineSegments(cartonEdges, lineMat);
    edgeLines.position.set(0, cH / 2, 0);
    this.cartonGroup.add(edgeLines);

    // Mặt thùng bán trong suốt
    const boxMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      transparent: true,
      opacity: 0.14,
      roughness: 0.6,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    const boxMesh = new THREE.Mesh(cartonGeom, boxMat);
    boxMesh.position.set(0, cH / 2, 0);
    this.cartonGroup.add(boxMesh);

    // 2. Vẽ Các Túi 3D Thật (kế thừa từ Tab 1) bên trong thùng
    if (orientation && nx > 0 && ny > 0 && nz > 0) {
      const bDx = orientation.dx;
      const bDy = orientation.dy;
      const bDz = orientation.dz;

      const effDims = (packingTolerance && packingTolerance.effectiveDims)
        ? packingTolerance.effectiveDims
        : (bagResult && bagResult.actualFilled ? bagResult.actualFilled : { length: bDz, width: bDx, thickness: bDy });
      const heightCompMm = (packingTolerance && packingTolerance.appliedHeightCompressMm) ? packingTolerance.appliedHeightCompressMm : 0;
      const bagTypeId = (bagResult && bagResult.bagTypeId) ? bagResult.bagTypeId : 'doypack_zipper';
      const fillRatio = (bagResult && bagResult.fillRatio) ? bagResult.fillRatio : 75;
      const fruitColor = this.getCartonFruitColor(fruitInfo);

      // Tạo 1 template 3D chuẩn kích thước sau nén/dung sai (thu nhỏ 3% tạo khe tách trực quan giữa các túi)
      const pouchTemplate = this.createPouchTemplateForCarton(
        bagTypeId,
        effDims.width * 0.96,
        effDims.length * 0.96,
        effDims.thickness * 0.94,
        fillRatio,
        heightCompMm,
        fruitColor
      );

      // Căn giữa khối túi trong lòng thùng
      const totalPackL = nx * bDx;
      const totalPackW = ny * bDy;

      const startX = -totalPackL / 2 + bDx / 2;
      const startZ = -totalPackW / 2 + bDy / 2;
      const startY = bDz / 2;

      // Xác định góc xoay Euler tương ứng 6 hướng xếp túi trong CartonOptimizer
      const applyOrientationRotation = (meshGroup, oriId) => {
        switch (oriId) {
          case 'upright_width': // dx=T, dy=W, dz=L
            meshGroup.rotation.set(0, Math.PI / 2, 0);
            break;
          case 'flat_length': // dx=L, dy=W, dz=T
            meshGroup.rotation.order = 'YXZ';
            meshGroup.rotation.set(-Math.PI / 2, Math.PI / 2, 0);
            break;
          case 'flat_width': // dx=W, dy=L, dz=T
            meshGroup.rotation.set(-Math.PI / 2, 0, 0);
            break;
          case 'side_length': // dx=L, dy=T, dz=W
            meshGroup.rotation.set(0, 0, -Math.PI / 2);
            break;
          case 'side_width': // dx=T, dy=L, dz=W
            meshGroup.rotation.order = 'YXZ';
            meshGroup.rotation.set(0, Math.PI / 2, -Math.PI / 2);
            break;
          case 'upright_length': // dx=W, dy=T, dz=L
          default:
            meshGroup.rotation.set(0, 0, 0);
            break;
        }
      };

      const maxToRender = Number(cartonFitResult.actualBags || cartonFitResult.targetBags || (nx * ny * nz));
      let renderedCount = 0;

      for (let iz = 0; iz < nz && renderedCount < maxToRender; iz++) {
        for (let iy = 0; iy < ny && renderedCount < maxToRender; iy++) {
          for (let ix = 0; ix < nx && renderedCount < maxToRender; ix++) {
            const posX = startX + ix * bDx;
            const posZ = startZ + iy * bDy;
            const posY = startY + iz * bDz;

            const pouchClone = pouchTemplate.clone();
            pouchClone.position.set(posX, posY, posZ);
            applyOrientationRotation(pouchClone, orientation.id);
            this.cartonGroup.add(pouchClone);
            renderedCount++;
          }
        }
      }
    }

    // Reset camera target
    if (this.cartonControls) {
      this.cartonControls.target.set(0, cH / 2, 0);
      this.cartonControls.update();
    }
  }

  /* =========================================================================
     4. RENDER MÔ HÌNH PALLET VÀ CÁC THÙNG CARTON CHẤT TẦNG
     ========================================================================= */
  renderPallet(palletResult, activeTierLimit = 999) {
    if (!this.palletGroup) return;

    this.currentPalletPattern = palletResult;
    this.maxVisibleTier = activeTierLimit;

    // Xóa mô hình cũ
    while (this.palletGroup.children.length > 0) {
      this.palletGroup.remove(this.palletGroup.children[0]);
    }

    if (!palletResult) return;

    const { palletConfig, cartonDimensions, tier1Boxes, tier2Boxes, tiers, totalHeight } = palletResult;
    const pL = palletConfig.length;
    const pW = palletConfig.width;
    const baseH = palletConfig.baseHeight;
    const cH = cartonDimensions.height;

    // Dời tâm pallet về toạ độ (0, 0, 0)
    const palletShiftX = -pL / 2;
    const palletShiftZ = -pW / 2;

    // 1. Tạo Mô hình Đế Gỗ Pallet 3D Chuẩn (Wooden Pallet)
    this.createWoodenPalletModel(pL, pW, baseH);

    // 2. Tạo Các Thùng Carton Từng Lớp (Tiers)
    const visibleTiers = Math.min(tiers, this.maxVisibleTier);

    // Chất liệu Thùng Carton Giấy Kraft
    const kraftColors = [0xd49b6a, 0xcaa078, 0xd8a474];
    const tapeMat = new THREE.MeshStandardMaterial({ color: 0xfde047, roughness: 0.3, transparent: true, opacity: 0.75 });

    for (let t = 0; t < visibleTiers; t++) {
      // Tầng lẻ dùng tier1Boxes, tầng chẵn dùng tier2Boxes (so le khóa kiện)
      const isEvenTier = (t % 2 === 1);
      const boxesInTier = isEvenTier ? tier2Boxes : tier1Boxes;
      const tierElevation = baseH + t * cH;
      
      const tierBoxColor = isEvenTier ? 0xcc8d58 : 0xdb9f6c;
      const cartonMat = new THREE.MeshStandardMaterial({
        color: tierBoxColor,
        roughness: 0.75,
        metalness: 0.05
      });
      const cartonEdgeMat = new THREE.LineBasicMaterial({ color: 0x78350f, transparent: true, opacity: 0.6 });

      boxesInTier.forEach((b, bIdx) => {
        const boxLength = b.w;
        const boxWidth = b.h;

        // Tọa độ góc -> Tọa độ tâm Three.js
        const posX = palletShiftX + b.x + boxLength / 2;
        const posZ = palletShiftZ + b.y + boxWidth / 2;
        const posY = tierElevation + cH / 2;

        const boxGeom = new THREE.BoxGeometry(boxLength * 0.99, cH * 0.99, boxWidth * 0.99);
        const boxMesh = new THREE.Mesh(boxGeom, cartonMat);
        boxMesh.position.set(posX, posY, posZ);
        boxMesh.castShadow = true;
        boxMesh.receiveShadow = true;

        // Viền mép thùng
        const edgesGeom = new THREE.EdgesGeometry(boxGeom);
        const edgesLine = new THREE.LineSegments(edgesGeom, cartonEdgeMat);
        boxMesh.add(edgesLine);

        // Vạch băng dính vàng niêm phong trên nắp thùng
        const tapeWidth = Math.min(boxLength, boxWidth) * 0.22;
        const tapeGeom = new THREE.PlaneGeometry(boxLength * 0.95, tapeWidth);
        const tapeMesh = new THREE.Mesh(tapeGeom, tapeMat);
        tapeMesh.rotation.x = -Math.PI / 2;
        tapeMesh.position.y = (cH / 2) + 0.3;
        boxMesh.add(tapeMesh);

        this.palletGroup.add(boxMesh);
      });
    }

    // Cập nhật vị trí camera & controls
    if (this.palletControls) {
      this.palletControls.target.set(0, Math.min(totalHeight / 2, 700), 0);
      this.palletControls.update();
    }
  }

  /**
   * Tạo mô hình 3D chiếc Pallet gỗ chi tiết với các thanh ván và chân đố
   */
  createWoodenPalletModel(pL, pW, baseH) {
    const woodMat = new THREE.MeshStandardMaterial({
      color: 0x926c48,
      roughness: 0.85,
      metalness: 0.05
    });

    const shiftX = -pL / 2;
    const shiftZ = -pW / 2;

    const topBoardThick = 20;
    const blockHeight = baseH - 2 * topBoardThick; // thường ~110mm
    const bottomBoardThick = 20;

    // 1. Các thanh ván mặt trên (Top Deckboards: 5 đến 7 thanh)
    const numTopBoards = pL >= 1200 ? 7 : 5;
    const boardWidth = 100;
    const spacing = (pL - numTopBoards * boardWidth) / (numTopBoards - 1);

    for (let i = 0; i < numTopBoards; i++) {
      const bX = shiftX + i * (boardWidth + spacing) + boardWidth / 2;
      const bZ = 0;
      const bY = baseH - topBoardThick / 2;

      const boardGeom = new THREE.BoxGeometry(boardWidth, topBoardThick, pW);
      const boardMesh = new THREE.Mesh(boardGeom, woodMat);
      boardMesh.position.set(bX, bY, bZ);
      boardMesh.receiveShadow = true;
      boardMesh.castShadow = true;
      this.palletGroup.add(boardMesh);
    }

    // 2. Chân gù gỗ / Đố pallet (9 khối gỗ chịu tải góc, cạnh, tâm)
    const blockSize = 100;
    const xPosArr = [shiftX + blockSize / 2, 0, -shiftX - blockSize / 2];
    const zPosArr = [shiftZ + blockSize / 2, 0, -shiftZ - blockSize / 2];

    xPosArr.forEach(x => {
      zPosArr.forEach(z => {
        const blockGeom = new THREE.BoxGeometry(blockSize, blockHeight, blockSize);
        const blockMesh = new THREE.Mesh(blockGeom, woodMat);
        blockMesh.position.set(x, bottomBoardThick + blockHeight / 2, z);
        blockMesh.castShadow = true;
        blockMesh.receiveShadow = true;
        this.palletGroup.add(blockMesh);
      });
    });

    // 3. Ván giằng đáy (Bottom Boards: 3 thanh chạy dọc)
    const numBottomBoards = 3;
    zPosArr.forEach(z => {
      const botGeom = new THREE.BoxGeometry(pL, bottomBoardThick, blockSize);
      const botMesh = new THREE.Mesh(botGeom, woodMat);
      botMesh.position.set(0, bottomBoardThick / 2, z);
      botMesh.receiveShadow = true;
      this.palletGroup.add(botMesh);
    });
  }

  /* =========================================================================
     5. ĐIỀU KHIỂN GÓC NHÌN CAMERA NHANH
     ========================================================================= */
  setCameraView(target, viewType) {
    const isPallet = (target === 'pallet');
    const camera = isPallet ? this.palletCamera : this.cartonCamera;
    const controls = isPallet ? this.palletControls : this.cartonControls;
    if (!camera || !controls) return;

    const dist = isPallet ? 2400 : 700;
    const targetY = isPallet ? 600 : 150;

    switch (viewType) {
      case 'top': // Nhìn từ trên xuống (2D Blueprint)
        camera.position.set(0, dist * 1.2, 0.1);
        break;
      case 'front': // Mặt trước
        camera.position.set(0, targetY, dist);
        break;
      case 'side': // Mặt hông
        camera.position.set(dist, targetY, 0);
        break;
      case 'iso': // Phối cảnh 3D chuẩn
      default:
        camera.position.set(dist * 0.7, dist * 0.75, dist * 0.8);
        break;
    }
    controls.target.set(0, targetY, 0);
    controls.update();
  }

  /**
   * Chụp ảnh Snapshot từ 3D Canvas
   */
  captureSnapshot(target = 'pallet') {
    const renderer = target === 'pallet' ? this.palletRenderer : this.cartonRenderer;
    const scene = target === 'pallet' ? this.palletScene : this.cartonScene;
    const camera = target === 'pallet' ? this.palletCamera : this.cartonCamera;
    if (!renderer || !scene || !camera) return null;

    renderer.render(scene, camera);
    return renderer.domElement.toDataURL('image/png');
  }

  handleResize() {
    if (this.cartonContainer && this.cartonRenderer && this.cartonCamera) {
      const w = this.cartonContainer.clientWidth;
      const h = this.cartonContainer.clientHeight;
      this.cartonCamera.aspect = w / h;
      this.cartonCamera.updateProjectionMatrix();
      this.cartonRenderer.setSize(w, h);
    }
    if (this.palletContainer && this.palletRenderer && this.palletCamera) {
      const w = this.palletContainer.clientWidth;
      const h = this.palletContainer.clientHeight;
      this.palletCamera.aspect = w / h;
      this.palletCamera.updateProjectionMatrix();
      this.palletRenderer.setSize(w, h);
    }
  }
}

window.Visualizer3D = Visualizer3D;

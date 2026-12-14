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
     3. RENDER MÔ HÌNH THÙNG CARTON VÀ CÁC TÚI BÊN TRONG
     ========================================================================= */
  renderCarton(cartonFitResult, bagResult) {
    if (!this.cartonGroup) return;

    // Xóa mô hình cũ
    while (this.cartonGroup.children.length > 0) {
      this.cartonGroup.remove(this.cartonGroup.children[0]);
    }

    if (!cartonFitResult) return;

    const { carton, isFit, nx = 1, ny = 1, nz = 1, orientation } = cartonFitResult;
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
      opacity: 0.15,
      roughness: 0.6,
      side: THREE.DoubleSide
    });
    const boxMesh = new THREE.Mesh(cartonGeom, boxMat);
    boxMesh.position.set(0, cH / 2, 0);
    this.cartonGroup.add(boxMesh);

    // 2. Vẽ Các Túi Hàng (Nếu vừa hoặc mô phỏng)
    if (orientation) {
      const bDx = orientation.dx;
      const bDy = orientation.dy;
      const bDz = orientation.dz;

      const bagColor = bagResult?.bagTypeId === 'doypack_zipper' 
        ? 0x10b981 
        : (bagResult?.bagTypeId === 'three_side_zipper' 
            ? 0x06b6d4 
            : (bagResult?.bagTypeId === 'pillow' ? 0x8b5cf6 : 0x3b82f6));
      const bagMat = new THREE.MeshStandardMaterial({
        color: bagColor,
        roughness: 0.4,
        metalness: 0.1
      });

      const bagEdgeMat = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.4 });

      // Căn giữa khối túi trong lòng thùng
      const totalPackL = nx * bDx;
      const totalPackW = ny * bDy;
      const totalPackH = nz * bDz;

      const startX = -totalPackL / 2 + bDx / 2;
      const startZ = -totalPackW / 2 + bDy / 2;
      const startY = bDz / 2;

      for (let ix = 0; ix < nx; ix++) {
        for (let iy = 0; iy < ny; iy++) {
          for (let iz = 0; iz < nz; iz++) {
            const posX = startX + ix * bDx;
            const posZ = startZ + iy * bDy;
            const posY = startY + iz * bDz;

            // Hình học túi (bo tròn cạnh nhẹ để giống túi thực tế)
            const bagGeom = new THREE.BoxGeometry(bDx * 0.94, bDz * 0.94, bDy * 0.94);
            const bagMesh = new THREE.Mesh(bagGeom, bagMat);
            bagMesh.position.set(posX, posY, posZ);
            bagMesh.castShadow = true;
            bagMesh.receiveShadow = true;

            const bEdges = new THREE.EdgesGeometry(bagGeom);
            const bEdgeLine = new THREE.LineSegments(bEdges, bagEdgeMat);
            bagMesh.add(bEdgeLine);

            this.cartonGroup.add(bagMesh);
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

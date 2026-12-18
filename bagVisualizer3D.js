/**
 * BAGVISUALIZER3D.JS - Động cơ mô phỏng 3D bằng Three.js cho 4 loại túi bao bì IQF
 * Hỗ trợ:
 *  - Doypack Zipper (đáy bung oval, đường hàn mép, thanh zipper, rãnh xé tear notch)
 *  - Túi 3 Biên (Flat 3-Side Seal: hàn chữ U 3 cạnh + hàn miệng trên)
 *  - Túi 3 Biên Zipper (Flat Zip Pouch: 3 cạnh hàn + khóa zipper + rãnh xé)
 *  - Túi Gối (Pillow Pouch: hàn lưng giữa mặt sau + 2 đầu hàn ngang)
 *  - Hiển thị khối hàng + viên trái cây IQF 3D bên trong theo tỉ lệ lấp đầy & headspace thực tế
 *  - Chế độ X-Ray (trong suốt) / Màng đục & Chế độ Bản Trải Khuôn Bế (Dieline)
 */

class BagVisualizer3D {
  constructor(containerId) {
    this.container = document.getElementById(containerId);
    this.scene = null;
    this.camera = null;
    this.renderer = null;
    this.controls = null;
    this.bagGroup = null;
    this.gridHelper = null;

    this.xrayMode = true;       // Mặc định bật X-Ray để thấy rõ dung tích hàng & viên trái cây bên trong
    this.dielineMode = false;   // Chế độ trải phẳng khuôn bế Dieline
    this.lastRenderArgs = null;
    this.animFrameId = null;

    this.init();

    window.addEventListener('resize', () => {
      this.handleResize();
    });
  }

  init() {
    if (!this.container || typeof THREE === 'undefined') return;

    const width = this.container.clientWidth || 640;
    const height = this.container.clientHeight || 440;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0f172a);

    this.camera = new THREE.PerspectiveCamera(42, width / height, 1, 5000);
    this.camera.position.set(220, 175, 310);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.container.innerHTML = '';
    this.container.appendChild(this.renderer.domElement);

    if (typeof THREE.OrbitControls !== 'undefined') {
      this.controls = new THREE.OrbitControls(this.camera, this.renderer.domElement);
      this.controls.enableDamping = true;
      this.controls.dampingFactor = 0.06;
      this.controls.minDistance = 80;
      this.controls.maxDistance = 1400;
    }

    // Hệ thống ánh sáng studio làm nổi khối túi & độ bóng màng ghép PA/PE
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.72);
    this.scene.add(ambientLight);

    const keyLight = new THREE.DirectionalLight(0xffffff, 0.85);
    keyLight.position.set(260, 420, 320);
    keyLight.castShadow = true;
    this.scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0x93c5fd, 0.45);
    fillLight.position.set(-280, 180, -240);
    this.scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight(0xfde68a, 0.25);
    rimLight.position.set(0, -180, 260);
    this.scene.add(rimLight);

    // Mặt sàn & lưới tọa độ kỹ thuật
    this.gridHelper = new THREE.GridHelper(600, 24, 0x334155, 0x1e293b);
    this.gridHelper.position.y = -0.5;
    this.scene.add(this.gridHelper);

    this.bagGroup = new THREE.Group();
    this.scene.add(this.bagGroup);

    const animate = () => {
      this.animFrameId = requestAnimationFrame(animate);
      // Chỉ render khi tabBag đang hiển thị (tiết kiệm GPU/CPU)
      const tabBag = document.getElementById('tabBag');
      if (tabBag && tabBag.classList.contains('hidden')) return;
      if (this.controls) this.controls.update();
      if (this.renderer && this.scene && this.camera) {
        this.renderer.render(this.scene, this.camera);
      }
    };
    animate();
  }

  /**
   * Dọn bộ nhớ geometry & material trước khi dựng lại
   */
  clearGroup() {
    if (!this.bagGroup) return;
    while (this.bagGroup.children.length > 0) {
      const child = this.bagGroup.children[0];
      this.disposeObject(child);
      this.bagGroup.remove(child);
    }
  }

  disposeObject(obj) {
    if (!obj) return;
    if (obj.children && obj.children.length > 0) {
      for (let i = obj.children.length - 1; i >= 0; i--) {
        this.disposeObject(obj.children[i]);
      }
    }
    if (obj.geometry && typeof obj.geometry.dispose === 'function') {
      obj.geometry.dispose();
    }
    if (obj.material) {
      if (Array.isArray(obj.material)) {
        obj.material.forEach(m => m && typeof m.dispose === 'function' && m.dispose());
      } else if (typeof obj.material.dispose === 'function') {
        obj.material.dispose();
      }
    }
  }

  /**
   * Chọn màu trái cây IQF dựa theo mặt hàng đang chọn
   */
  getFruitColor(fruitId = '', fruitName = '') {
    const key = `${fruitId} ${fruitName}`.toLowerCase();
    if (key.includes('dragon') || key.includes('thanh long')) return 0xec4899;
    if (key.includes('avocado') || key.includes('bơ')) return 0x84cc16;
    if (key.includes('pineapple') || key.includes('dứa') || key.includes('thơm')) return 0xfacc15;
    if (key.includes('durian') || key.includes('sầu riêng')) return 0xfde047;
    if (key.includes('passion') || key.includes('chanh dây')) return 0xea580c;
    if (key.includes('banana') || key.includes('chuối')) return 0xfef08a;
    if (key.includes('straw') || key.includes('dâu')) return 0xef4444;
    return 0xf59e0b; // Mặc định: Xoài đông lạnh IQF vàng cam
  }

  /**
   * Hàm render chính được gọi mỗi khi thay đổi loại túi / kích thước / khối lượng / trái cây
   */
  renderBag(bagParams, bagResult, fruitInfo = {}) {
    if (!this.scene || !this.bagGroup || !bagParams || !bagResult) return;

    this.lastRenderArgs = { bagParams, bagResult, fruitInfo };
    this.clearGroup();

    const typeId = bagParams.bagTypeId || 'doypack_zipper';
    const W = Math.max(60, Number(bagParams.width) || 180);
    const H = Math.max(80, Number(bagParams.height) || 260);
    const G = Math.max(0, Number(bagParams.gusset) || 40);
    const sealMargin = Number(bagParams.sealMargin) || 8;
    const hasZipper = (typeId === 'doypack_zipper' || typeId === 'three_side_zipper');
    const zipOffset = hasZipper ? (Number(bagParams.zipperOffset) || 32) : 0;

    // Chiều dày phồng thực tế từ BagCalculator (hoặc override)
    const rawThick = (bagResult.actualFilled && bagResult.actualFilled.thickness)
      ? bagResult.actualFilled.thickness
      : (bagResult.estimatedFilled ? bagResult.estimatedFilled.thickness : 45);
    const T = Math.max(18, Number(rawThick) || 40);

    const fillRatioPct = Number(bagResult.fillRatio) || 0;
    const fruitColor = this.getFruitColor(fruitInfo.id, fruitInfo.name);

    // Cập nhật HUD overlay
    this.updateOverlayHUD(bagParams, bagResult, zipOffset, sealMargin);

    if (this.dielineMode) {
      if (this.gridHelper) this.gridHelper.visible = false;
      this.buildDielineBlueprint(typeId, W, H, G, sealMargin, zipOffset);
      this.focusCameraForDieline(typeId, W, H, G);
      return;
    }

    if (this.gridHelper) this.gridHelper.visible = true;

    // 1. Dựng vỏ túi 3D tham số hóa theo đúng 4 loại túi
    const pouchMeta = { typeId, W, H, G, T, sealMargin, zipOffset, hasZipper, fillRatioPct, fruitColor };
    this.buildPouchShell3D(pouchMeta);

    // 2. Dựng khối dung tích hàng + hạt trái cây IQF 3D bên trong + vạch headspace
    this.buildProductFill3D(pouchMeta);

    // 3. Dựng thước đo kích thước 3D (W, H, Độ phồng/Đáy G)
    this.buildDimensionGuides3D(pouchMeta);

    // Tự căn target camera vào giữa thân túi
    if (this.controls) {
      this.controls.target.set(0, H * 0.5, 0);
      this.controls.update();
    }
  }

  /**
   * Tính độ dày nửa thân túi (half-depth Z) tại tọa độ chuẩn hóa u in [-1, 1] (trái->phải), v in [0, 1] (đáy->miệng)
   */
  evaluateHalfDepth(typeId, u, v, halfT, halfGussetDepth, sealU, sealBotV, sealTopV, zipV) {
    const absU = Math.abs(u);

    if (typeId === 'doypack_zipper') {
      // Biên hàn 2 bên dẹt sát về 0
      if (absU >= 1 - sealU) return 0.5;
      // Phần trên zipper dẹt về đường hàn miệng
      if (v >= zipV) {
        const t = Math.min(1, (v - zipV) / Math.max(0.01, 1 - zipV));
        return Math.max(0.6, 2.2 * (1 - t));
      }
      // Thân dưới zipper: mặt cắt ngang hình elip, dọc theo chiều cao thuôn nêm từ đáy bung oval lên zipper
      const uNorm = absU / Math.max(0.05, 1 - sealU);
      const radialU = Math.sqrt(Math.max(0, 1 - Math.pow(uNorm, 2.2)));
      const vNorm = v / Math.max(0.05, zipV); // 0 ở đáy, 1 ở đường zipper
      // Đáy bung mạnh theo gusset (hoặc độ phồng), hơi phình nhẹ ở 18% chiều cao rồi thuôn lên cổ zipper
      const baseDepth = Math.max(halfT, halfGussetDepth * 0.92);
      const profileV = Math.pow(1 - vNorm, 0.72) * (0.88 + 0.24 * Math.sin(vNorm * Math.PI));
      return Math.max(0.8, baseDepth * radialU * profileV);
    }

    if (typeId === 'pillow') {
      // Túi gối hàn lưng: 2 đầu trên/dưới dẹt về 0, 2 cạnh trái/phải uốn tròn tự nhiên (không có biên hàn dọc)
      if (v <= sealBotV || v >= 1 - sealTopV) return 0.5;
      const vNorm = (v - sealBotV) / Math.max(0.05, 1 - sealBotV - sealTopV);
      const radialU = Math.sqrt(Math.max(0, 1 - Math.pow(absU, 2.4)));
      const profileV = Math.pow(Math.sin(vNorm * Math.PI), 0.58);
      return Math.max(0.6, halfT * radialU * profileV);
    }

    if (typeId === 'three_side_zipper') {
      // Túi 3 biên zipper: 3 biên hàn dẹt, kẹp phẳng ở đường zipper
      if (absU >= 1 - sealU || v <= sealBotV) return 0.5;
      if (v >= zipV) {
        const t = Math.min(1, (v - zipV) / Math.max(0.01, 1 - zipV));
        return Math.max(0.5, 1.8 * (1 - t));
      }
      const uNorm = absU / Math.max(0.05, 1 - sealU);
      const vNorm = (v - sealBotV) / Math.max(0.05, zipV - sealBotV);
      const radialU = Math.pow(Math.cos(uNorm * Math.PI * 0.5), 0.75);
      const profileV = Math.pow(Math.sin(vNorm * Math.PI), 0.65);
      return Math.max(0.6, halfT * radialU * profileV);
    }

    // three_side_seal (Túi 3 biên phẳng)
    if (absU >= 1 - sealU || v <= sealBotV || v >= 1 - sealTopV) return 0.5;
    const uNorm = absU / Math.max(0.05, 1 - sealU);
    const vNorm = (v - sealBotV) / Math.max(0.05, 1 - sealBotV - sealTopV);
    const radialU = Math.pow(Math.cos(uNorm * Math.PI * 0.5), 0.72);
    const profileV = Math.pow(Math.sin(vNorm * Math.PI), 0.62);
    return Math.max(0.6, halfT * radialU * profileV);
  }

  /**
   * Dựng vỏ túi 3D (mặt trước, mặt sau, đáy gusset, biên hàn nhiệt, zipper, rãnh xé, vây hàn lưng)
   */
  buildPouchShell3D(meta) {
    const { typeId, W, H, G, T, sealMargin, zipOffset, hasZipper } = meta;
    const halfW = W / 2;
    const halfT = T / 2;
    const gussetExpanded = Math.max(20, (G > 0 ? G : 35) * 1.85);
    const halfGussetDepth = gussetExpanded / 2;

    const sealU = (typeId === 'pillow') ? 0 : Math.min(0.18, (sealMargin / W) * 2);
    const sealBotV = (typeId === 'doypack_zipper') ? 0 : Math.min(0.12, sealMargin / H);
    const sealTopV = Math.min(0.12, (sealMargin + 2) / H);
    const zipV = hasZipper ? Math.max(0.5, 1 - zipOffset / H) : 1 - sealTopV;

    const segU = 36;
    const segV = 44;

    // Tạo 2 bề mặt lưới (mặt trước side=+1, mặt sau side=-1)
    const buildFaceGeometry = (side) => {
      const geo = new THREE.PlaneGeometry(W, H, segU, segV);
      const pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const px = pos.getX(i); // [-W/2, W/2]
        const py = pos.getY(i); // [-H/2, H/2]
        const u = px / halfW;
        const v = (py + H / 2) / H; // [0, 1]

        const zDepth = this.evaluateHalfDepth(typeId, u, v, halfT, halfGussetDepth, sealU, sealBotV, sealTopV, zipV);
        // Thu hẹp nhẹ chiều rộng ở giữa khi phồng (hiệu ứng thực tế của màng mềm không co giãn)
        const shrinkX = (typeId === 'doypack_zipper')
          ? 1 - 0.04 * Math.sin(v * Math.PI)
          : 1 - 0.08 * (zDepth / Math.max(1, halfT)) * 0.6;
        pos.setX(i, px * shrinkX);
        pos.setY(i, py + H / 2); // Đưa đáy túi về y = 0
        pos.setZ(i, side * zDepth);
      }
      geo.computeVertexNormals();
      return geo;
    };

    // Vật liệu màng ghép PA/PE đông lạnh (chuyển đổi X-Ray / Màng đục)
    const shellMat = new THREE.MeshPhysicalMaterial({
      color: this.xrayMode ? 0xe2e8f0 : 0xf1f5f9,
      metalness: this.xrayMode ? 0.08 : 0.14,
      roughness: this.xrayMode ? 0.22 : 0.32,
      transparent: true,
      opacity: this.xrayMode ? 0.28 : 0.88,
      side: THREE.DoubleSide,
      depthWrite: !this.xrayMode
    });

    const frontMesh = new THREE.Mesh(buildFaceGeometry(1), shellMat);
    const backMesh = new THREE.Mesh(buildFaceGeometry(-1), shellMat);
    this.bagGroup.add(frontMesh);
    this.bagGroup.add(backMesh);

    // Đường viền tinh tế bao quanh mặt trước/sau để nhìn sắc nét trên nền tối
    const outlineMat = new THREE.LineBasicMaterial({ color: 0x94a3b8, transparent: true, opacity: 0.75 });
    const buildProfileLoop = (side) => {
      const pts = [];
      // Cạnh trái từ đáy lên đỉnh
      for (let j = 0; j <= 24; j++) {
        const v = j / 24;
        const z = side * this.evaluateHalfDepth(typeId, -1, v, halfT, halfGussetDepth, sealU, sealBotV, sealTopV, zipV);
        pts.push(new THREE.Vector3(-halfW, v * H, z));
      }
      // Miệng trên trái sang phải
      for (let i = 1; i <= 12; i++) {
        const u = -1 + (2 * i) / 12;
        pts.push(new THREE.Vector3(u * halfW, H, side * 0.5));
      }
      // Cạnh phải từ đỉnh xuống đáy
      for (let j = 23; j >= 0; j--) {
        const v = j / 24;
        const z = side * this.evaluateHalfDepth(typeId, 1, v, halfT, halfGussetDepth, sealU, sealBotV, sealTopV, zipV);
        pts.push(new THREE.Vector3(halfW, v * H, z));
      }
      const g = new THREE.BufferGeometry().setFromPoints(pts);
      return new THREE.Line(g, outlineMat);
    };
    this.bagGroup.add(buildProfileLoop(1));
    this.bagGroup.add(buildProfileLoop(-1));

    // Vật liệu vùng biên hàn nhiệt (mờ đục màu xanh bạc)
    const sealMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      roughness: 0.45,
      metalness: 0.2,
      transparent: true,
      opacity: this.xrayMode ? 0.55 : 0.92,
      side: THREE.DoubleSide
    });

    // A. Biên hàn 2 bên (trái & phải) cho Doypack, 3 Biên, 3 Biên Zipper
    if (typeId !== 'pillow') {
      const sideSealGeo = new THREE.BoxGeometry(sealMargin, H, 1.4);
      const leftSeal = new THREE.Mesh(sideSealGeo, sealMat);
      leftSeal.position.set(-halfW + sealMargin / 2, H / 2, 0);
      const rightSeal = new THREE.Mesh(sideSealGeo, sealMat);
      rightSeal.position.set(halfW - sealMargin / 2, H / 2, 0);
      this.bagGroup.add(leftSeal, rightSeal);
    }

    // B. Đường hàn miệng trên (Top Seal) cho cả 4 loại túi
    const topSealH = (typeId === 'pillow') ? Math.max(10, sealMargin + 3) : Math.max(8, sealMargin);
    const topSealGeo = new THREE.BoxGeometry(W, topSealH, 1.5);
    const topSeal = new THREE.Mesh(topSealGeo, sealMat);
    topSeal.position.set(0, H - topSealH / 2, 0);
    this.bagGroup.add(topSeal);

    // C. Chi tiết đặc trưng đáy/lưng theo từng loại túi
    if (typeId === 'doypack_zipper') {
      // Đáy bung hình oval + nếp gấp chữ W bên trong (đặc trưng stand-up pouch dieline)
      const usableW = Math.max(30, W - 2 * sealMargin);
      const ovalRx = usableW * 0.48;
      const ovalRz = Math.max(halfT, halfGussetDepth * 0.92) * 0.96;

      const ovalShape = new THREE.Shape();
      ovalShape.absellipse(0, 0, ovalRx, ovalRz, 0, Math.PI * 2, false, 0);
      const ovalGeo = new THREE.ShapeGeometry(ovalShape, 36);
      const ovalMat = new THREE.MeshStandardMaterial({
        color: 0xcbd5e1,
        roughness: 0.35,
        metalness: 0.15,
        transparent: true,
        opacity: this.xrayMode ? 0.38 : 0.85,
        side: THREE.DoubleSide
      });
      const bottomOval = new THREE.Mesh(ovalGeo, ovalMat);
      bottomOval.rotation.x = Math.PI / 2;
      bottomOval.position.y = 1.2;
      this.bagGroup.add(bottomOval);

      // Viền oval đáy (nhìn cực rõ khi xoay góc Mặt Đáy hoặc 3D Iso)
      const ovalEdges = new THREE.EdgesGeometry(ovalGeo);
      const ovalLine = new THREE.LineSegments(ovalEdges, new THREE.LineBasicMaterial({ color: 0x38bdf8 }));
      ovalLine.rotation.x = Math.PI / 2;
      ovalLine.position.y = 1.4;
      this.bagGroup.add(ovalLine);

      // Đường vòm đáy chữ W đặc trưng trên mặt trước & sau (gusset arch)
      const archH = Math.min(G * 0.72, H * 0.16);
      const archCurve = new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(-usableW / 2, 2, 0),
        new THREE.Vector3(0, archH, 0),
        new THREE.Vector3(usableW / 2, 2, 0)
      );
      const archPts = archCurve.getPoints(24);
      const archGeo = new THREE.BufferGeometry().setFromPoints(archPts);
      const archMat = new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.85 });
      const archFront = new THREE.Line(archGeo, archMat);
      archFront.position.z = ovalRz * 0.72;
      const archBack = new THREE.Line(archGeo, archMat);
      archBack.position.z = -ovalRz * 0.72;
      this.bagGroup.add(archFront, archBack);
    } else if (typeId === 'pillow') {
      // Đường hàn đáy ngang (Bottom fin seal)
      const botSealH = Math.max(10, sealMargin + 3);
      const botSeal = new THREE.Mesh(new THREE.BoxGeometry(W, botSealH, 1.5), sealMat);
      botSeal.position.set(0, botSealH / 2, 0);
      this.bagGroup.add(botSeal);

      // Vây hàn lưng giữa mặt sau (Center Back Fin Seal - đặc trưng máy đóng gói VFFS)
      const finWidth = 10;
      const finGeo = new THREE.PlaneGeometry(finWidth, H - botSealH * 0.6, 2, 28);
      const finPos = finGeo.attributes.position;
      for (let i = 0; i < finPos.count; i++) {
        const fx = finPos.getX(i); // [-5, 5]
        const fy = finPos.getY(i);
        const v = (fy + H / 2) / H;
        const backZ = -this.evaluateHalfDepth(typeId, 0, v, halfT, halfGussetDepth, sealU, sealBotV, sealTopV, zipV);
        // Vây gập nhẹ sang một bên ở mặt sau
        finPos.setX(i, fx + finWidth * 0.45);
        finPos.setY(i, fy + H / 2);
        finPos.setZ(i, backZ - 1.2 - Math.abs(fx) * 0.15);
      }
      finGeo.computeVertexNormals();
      const finMat = new THREE.MeshStandardMaterial({
        color: 0x64748b,
        roughness: 0.4,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide
      });
      const finMesh = new THREE.Mesh(finGeo, finMat);
      this.bagGroup.add(finMesh);
    } else {
      // Túi 3 biên & 3 biên zipper: Đường hàn đáy phẳng (Bottom Seal)
      const botSeal = new THREE.Mesh(new THREE.BoxGeometry(W, sealMargin, 1.5), sealMat);
      botSeal.position.set(0, sealMargin / 2, 0);
      this.bagGroup.add(botSeal);
    }

    // D. Thanh khóa Zipper & Rãnh xé (Tear Notch) cho Doypack Zipper và 3 Biên Zipper
    if (hasZipper) {
      const zipY = H - zipOffset;
      const zipW = Math.max(30, W - 2 * sealMargin);
      const zipMat = new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0284c7,
        emissiveIntensity: 0.35,
        roughness: 0.25,
        metalness: 0.1
      });
      // 2 rãnh miết zipper song song
      const zipBar1 = new THREE.Mesh(new THREE.BoxGeometry(zipW, 2.4, 3.6), zipMat);
      zipBar1.position.set(0, zipY + 1.8, 0);
      const zipBar2 = new THREE.Mesh(new THREE.BoxGeometry(zipW, 2.0, 3.6), zipMat);
      zipBar2.position.set(0, zipY - 1.6, 0);
      this.bagGroup.add(zipBar1, zipBar2);

      // Rãnh xé hình chữ V (Tear Notches) ở 2 mép trên zipper
      const notchY = H - Math.max(12, zipOffset * 0.52);
      const notchMat = new THREE.MeshBasicMaterial({ color: 0xf97316 });
      const notchGeo = new THREE.ConeGeometry(3.2, 6, 3);
      const leftNotch = new THREE.Mesh(notchGeo, notchMat);
      leftNotch.rotation.z = -Math.PI / 2;
      leftNotch.position.set(-halfW + 2.5, notchY, 0);
      const rightNotch = new THREE.Mesh(notchGeo, notchMat);
      rightNotch.rotation.z = Math.PI / 2;
      rightNotch.position.set(halfW - 2.5, notchY, 0);
      this.bagGroup.add(leftNotch, rightNotch);
    }
  }

  /**
   * Dựng khối dung tích hàng + các viên trái cây đông lạnh IQF bên trong túi + vạch mức đầy / headspace
   */
  buildProductFill3D(meta) {
    const { typeId, W, H, G, T, sealMargin, zipOffset, hasZipper, fillRatioPct, fruitColor } = meta;
    const halfW = W / 2;
    const halfT = T / 2;
    const gussetExpanded = Math.max(20, (G > 0 ? G : 35) * 1.85);
    const halfGussetDepth = gussetExpanded / 2;

    const sealU = (typeId === 'pillow') ? 0 : Math.min(0.18, (sealMargin / W) * 2);
    const sealBotV = (typeId === 'doypack_zipper') ? 0 : Math.min(0.12, sealMargin / H);
    const sealTopV = Math.min(0.12, (sealMargin + 2) / H);
    const zipV = hasZipper ? Math.max(0.5, 1 - zipOffset / H) : 1 - sealTopV;

    // Khoang hữu dụng theo trục Y: từ yMin đến yMax
    const yMin = (typeId === 'doypack_zipper') ? 3 : (sealMargin + 2);
    const yMax = hasZipper ? (H - zipOffset - 4) : (H - sealMargin - 4);
    const usableH = Math.max(20, yMax - yMin);

    // Chiều cao thực tế mức hàng theo % lấp đầy (nếu >100% sẽ tràn vượt quá yMax để cảnh báo trực quan!)
    const clampedRatio = Math.max(0.05, Math.min(1.12, fillRatioPct / 100));
    const fillTopY = Math.min(H - 2, yMin + usableH * clampedRatio);
    const fillH = Math.max(8, fillTopY - yMin);

    // Màu trạng thái theo % lấp đầy
    let statusColor = 0x10b981; // Chuẩn 50-85%
    if (fillRatioPct > 100) statusColor = 0xef4444;
    else if (fillRatioPct > 85) statusColor = 0xf59e0b;
    else if (fillRatioPct < 50) statusColor = 0x38bdf8;

    // 1. Khối dung tích hàng mờ bên trong ôm sát biên dạng túi
    const segU = 22;
    const segV = 20;
    const buildFillFace = (side) => {
      const geo = new THREE.PlaneGeometry(W * 0.92, fillH, segU, segV);
      const pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const px = pos.getX(i);
        const py = pos.getY(i); // [-fillH/2, fillH/2]
        const worldY = yMin + py + fillH / 2;
        const u = px / halfW;
        const v = Math.max(0.01, Math.min(0.99, worldY / H));

        const zShell = this.evaluateHalfDepth(typeId, u, v, halfT, halfGussetDepth, sealU, sealBotV, sealTopV, zipV);
        const zFill = Math.max(0.4, zShell * 0.86);
        const usableScale = (typeId === 'pillow') ? 0.92 : Math.max(0.65, (W - 2 * sealMargin - 4) / W);
        pos.setX(i, px * usableScale);
        pos.setY(i, worldY);
        pos.setZ(i, side * zFill);
      }
      geo.computeVertexNormals();
      return geo;
    };

    const fillMat = new THREE.MeshStandardMaterial({
      color: fruitColor,
      roughness: 0.65,
      metalness: 0.05,
      transparent: true,
      opacity: this.xrayMode ? 0.42 : 0.18,
      side: THREE.DoubleSide
    });
    this.bagGroup.add(new THREE.Mesh(buildFillFace(1), fillMat));
    this.bagGroup.add(new THREE.Mesh(buildFillFace(-1), fillMat));

    // 2. Rải các viên trái cây đông lạnh IQF 3D bên trong khoang chứa (InstancedMesh cực nhẹ)
    const usableW = (typeId === 'pillow') ? (W * 0.86) : Math.max(24, W - 2 * sealMargin - 8);
    const cubeSize = Math.max(7, Math.min(18, Math.round(Math.min(usableW, T) * 0.24)));
    const cubeGeo = new THREE.BoxGeometry(cubeSize, cubeSize * 0.92, cubeSize * 0.88);
    const cubeMat = new THREE.MeshStandardMaterial({
      color: fruitColor,
      roughness: 0.55,
      metalness: 0.05
    });

    // Sinh tọa độ deterministic (không bị nhấp nháy mỗi lần kéo slider)
    const positions = [];
    let seed = 1337;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    const targetCount = Math.min(180, Math.max(24, Math.round((usableW * fillH * T) / (cubeSize * cubeSize * cubeSize * 2.6))));
    let attempts = 0;
    while (positions.length < targetCount && attempts < targetCount * 5) {
      attempts++;
      const worldY = yMin + cubeSize * 0.55 + rand() * Math.max(2, fillH - cubeSize * 1.1);
      const v = Math.max(0.02, Math.min(0.98, worldY / H));
      const u = (rand() * 2 - 1) * (1 - sealU - 0.08);
      const px = u * halfW * 0.88;
      const maxZ = this.evaluateHalfDepth(typeId, u, v, halfT, halfGussetDepth, sealU, sealBotV, sealTopV, zipV) - cubeSize * 0.55;
      if (maxZ < 2) continue;
      const pz = (rand() * 2 - 1) * maxZ * 0.82;
      positions.push({ x: px, y: worldY, z: pz, rx: rand() * Math.PI, ry: rand() * Math.PI, rz: rand() * Math.PI });
    }

    if (positions.length > 0 && typeof THREE.InstancedMesh !== 'undefined') {
      const instanced = new THREE.InstancedMesh(cubeGeo, cubeMat, positions.length);
      const dummy = new THREE.Object3D();
      const colorTmp = new THREE.Color();
      positions.forEach((p, idx) => {
        dummy.position.set(p.x, p.y, p.z);
        dummy.rotation.set(p.rx, p.ry, p.rz);
        const s = 0.82 + (idx % 5) * 0.08;
        dummy.scale.set(s, s, s);
        dummy.updateMatrix();
        instanced.setMatrixAt(idx, dummy.matrix);
        // Biến thiên nhẹ độ sáng giữa các viên trái cây cho sinh động
        colorTmp.setHex(fruitColor);
        colorTmp.offsetHSL(0, 0, ((idx % 7) - 3) * 0.025);
        if (typeof instanced.setColorAt === 'function') {
          instanced.setColorAt(idx, colorTmp);
        }
      });
      instanced.instanceMatrix.needsUpdate = true;
      if (instanced.instanceColor) instanced.instanceColor.needsUpdate = true;
      this.bagGroup.add(instanced);
    }

    // 3. Vạch mức đầy (Fill Level Ring) phát sáng theo trạng thái đạt/cảnh báo/tràn
    const vFill = Math.max(0.05, Math.min(0.96, fillTopY / H));
    const fillRingPts = [];
    for (let i = 0; i <= 32; i++) {
      const theta = (i / 32) * Math.PI * 2;
      const u = Math.cos(theta) * (1 - sealU - 0.02);
      const maxZ = this.evaluateHalfDepth(typeId, u, vFill, halfT, halfGussetDepth, sealU, sealBotV, sealTopV, zipV);
      fillRingPts.push(new THREE.Vector3(u * halfW * 0.96, fillTopY, Math.sin(theta) * Math.max(2, maxZ + 1.5)));
    }
    const fillRingGeo = new THREE.BufferGeometry().setFromPoints(fillRingPts);
    const fillRingLine = new THREE.Line(fillRingGeo, new THREE.LineBasicMaterial({ color: statusColor }));
    this.bagGroup.add(fillRingLine);

    // 4. Vạch giới hạn an toàn (Safe Max Line ~ 85% khoang chứa) nét đứt màu trắng xanh
    const safeY = yMin + usableH * 0.85;
    const vSafe = Math.max(0.1, Math.min(0.95, safeY / H));
    const safeDepth = this.evaluateHalfDepth(typeId, 0, vSafe, halfT, halfGussetDepth, sealU, sealBotV, sealTopV, zipV) + 3;
    const safeLineGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-halfW - 6, safeY, safeDepth),
      new THREE.Vector3(halfW + 6, safeY, safeDepth)
    ]);
    const safeLineMat = new THREE.LineDashedMaterial({
      color: 0x34d399,
      dashSize: 6,
      gapSize: 4,
      transparent: true,
      opacity: 0.75
    });
    const safeLine = new THREE.Line(safeLineGeo, safeLineMat);
    if (typeof safeLine.computeLineDistances === 'function') safeLine.computeLineDistances();
    this.bagGroup.add(safeLine);
  }

  /**
   * Vẽ các thanh thước đo kỹ thuật W, H, Độ phồng T/G cạnh túi 3D
   */
  buildDimensionGuides3D(meta) {
    const { typeId, W, H, G, T } = meta;
    const halfW = W / 2;
    const gussetExpanded = Math.max(20, (G > 0 ? G : 35) * 1.85);
    const depthZ = (typeId === 'doypack_zipper') ? Math.max(T, gussetExpanded * 0.92) : T;
    const halfZ = depthZ / 2;

    const guideMat = new THREE.LineBasicMaterial({ color: 0x64748b, transparent: true, opacity: 0.65 });
    const addLine = (p1, p2) => {
      const g = new THREE.BufferGeometry().setFromPoints([p1, p2]);
      this.bagGroup.add(new THREE.Line(g, guideMat));
    };

    // Thước chiều rộng W ở đáy phía trước
    const zFront = halfZ + 18;
    addLine(new THREE.Vector3(-halfW, 0, zFront), new THREE.Vector3(halfW, 0, zFront));
    addLine(new THREE.Vector3(-halfW, 0, zFront - 5), new THREE.Vector3(-halfW, 0, zFront + 5));
    addLine(new THREE.Vector3(halfW, 0, zFront - 5), new THREE.Vector3(halfW, 0, zFront + 5));

    // Thước chiều cao H bên cạnh phải
    const xRight = halfW + 18;
    addLine(new THREE.Vector3(xRight, 0, 0), new THREE.Vector3(xRight, H, 0));
    addLine(new THREE.Vector3(xRight - 5, 0, 0), new THREE.Vector3(xRight + 5, 0, 0));
    addLine(new THREE.Vector3(xRight - 5, H, 0), new THREE.Vector3(xRight + 5, H, 0));

    // Thước độ phồng / đáy xếp bên cạnh trái
    const xLeft = -halfW - 18;
    addLine(new THREE.Vector3(xLeft, 0, -halfZ), new THREE.Vector3(xLeft, 0, halfZ));
    addLine(new THREE.Vector3(xLeft - 5, 0, -halfZ), new THREE.Vector3(xLeft + 5, 0, -halfZ));
    addLine(new THREE.Vector3(xLeft - 5, 0, halfZ), new THREE.Vector3(xLeft + 5, 0, halfZ));
  }

  /**
   * CHẾ ĐỘ BẢN TRẢI KHUÔN BẾ (FLAT DIELINE BLUEPRINT)
   * Dựng mặt trải phẳng kỹ thuật theo chuẩn dieline stand-up pouch / 3-side / pillow
   */
  buildDielineBlueprint(typeId, W, H, G, sealMargin, zipOffset) {
    const cutMat = new THREE.LineBasicMaterial({ color: 0xf43f5e });     // Đường cắt (Cut line - đỏ)
    const creaseMat = new THREE.LineDashedMaterial({ color: 0xfacc15, dashSize: 6, gapSize: 4 }); // Đường cấn/gấp (vàng nét đứt)
    const zipMat = new THREE.LineDashedMaterial({ color: 0x38bdf8, dashSize: 5, gapSize: 3 });    // Đường zipper (xanh dương)
    const panelMat = new THREE.MeshBasicMaterial({ color: 0x1e293b, side: THREE.DoubleSide });
    const sealZoneMat = new THREE.MeshBasicMaterial({ color: 0x334155, transparent: true, opacity: 0.75, side: THREE.DoubleSide });

    const addRectOutline = (x, y, w, h, mat, z = 0.5) => {
      const pts = [
        new THREE.Vector3(x, y, z),
        new THREE.Vector3(x + w, y, z),
        new THREE.Vector3(x + w, y + h, z),
        new THREE.Vector3(x, y + h, z),
        new THREE.Vector3(x, y, z)
      ];
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), mat);
      if (typeof line.computeLineDistances === 'function') line.computeLineDistances();
      this.bagGroup.add(line);
    };

    const addPanel = (x, y, w, h, mat, z = 0) => {
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
      mesh.position.set(x + w / 2, y + h / 2, z);
      this.bagGroup.add(mesh);
    };

    const addLineSeg = (x1, y1, x2, y2, mat, z = 0.8) => {
      const line = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(x1, y1, z), new THREE.Vector3(x2, y2, z)]),
        mat
      );
      if (typeof line.computeLineDistances === 'function') line.computeLineDistances();
      this.bagGroup.add(line);
    };

    if (typeId === 'doypack_zipper') {
      // Dieline Stand-Up Pouch: Mặt Trước (H) + Đáy Gusset trải phẳng (2*G) + Mặt Sau (H)
      const gFlat = Math.max(40, G * 2);
      const totalH = H + gFlat + H;
      const startX = -W / 2;
      const startY = -totalH / 2;

      // Nền tổng thể
      addPanel(startX, startY, W, totalH, panelMat, 0);
      // Biên hàn 2 bên trái/phải
      addPanel(startX, startY, sealMargin, totalH, sealZoneMat, 0.2);
      addPanel(startX + W - sealMargin, startY, sealMargin, totalH, sealZoneMat, 0.2);
      // Biên hàn miệng trên (Mặt trước ở trên & Mặt sau ở dưới)
      addPanel(startX, startY + totalH - sealMargin, W, sealMargin, sealZoneMat, 0.2);
      addPanel(startX, startY, W, sealMargin, sealZoneMat, 0.2);

      // Đường cắt ngoài cùng
      addRectOutline(startX, startY, W, totalH, cutMat, 0.8);

      // Đường gấp đáy Gusset (3 đường cấn: đầu gusset, giữa gusset, cuối gusset)
      const yG1 = startY + H;
      const yGMid = startY + H + gFlat / 2;
      const yG2 = startY + H + gFlat;
      addLineSeg(startX, yG1, startX + W, yG1, creaseMat);
      addLineSeg(startX, yGMid, startX + W, yGMid, creaseMat);
      addLineSeg(startX, yG2, startX + W, yG2, creaseMat);

      // Đường biên hàn trong
      addLineSeg(startX + sealMargin, startY, startX + sealMargin, startY + totalH, creaseMat);
      addLineSeg(startX + W - sealMargin, startY, startX + W - sealMargin, startY + totalH, creaseMat);

      // Đường Zipper cả 2 mặt
      addLineSeg(startX + sealMargin, startY + totalH - zipOffset, startX + W - sealMargin, startY + totalH - zipOffset, zipMat);
      addLineSeg(startX + sealMargin, startY + zipOffset, startX + W - sealMargin, startY + zipOffset, zipMat);
    } else if (typeId === 'pillow') {
      // Dieline Túi Gối: Vây hàn lưng (10mm) + Mặt sau (W/2) + Mặt trước (W) + Mặt sau (W/2) + Vây hàn lưng (10mm)
      const fin = 10;
      const totalW = W * 2 + fin * 2;
      const startX = -totalW / 2;
      const startY = -H / 2;

      addPanel(startX, startY, totalW, H, panelMat, 0);
      addPanel(startX, startY, fin, H, sealZoneMat, 0.2);
      addPanel(startX + totalW - fin, startY, fin, H, sealZoneMat, 0.2);
      addPanel(startX, startY, totalW, sealMargin + 3, sealZoneMat, 0.2);
      addPanel(startX, startY + H - sealMargin - 3, totalW, sealMargin + 3, sealZoneMat, 0.2);

      addRectOutline(startX, startY, totalW, H, cutMat, 0.8);
      // Đường gấp 2 bên hông & đường hàn lưng
      addLineSeg(startX + fin, startY, startX + fin, startY + H, creaseMat);
      addLineSeg(startX + fin + W / 2, startY, startX + fin + W / 2, startY + H, creaseMat);
      addLineSeg(startX + fin + W * 1.5, startY, startX + fin + W * 1.5, startY + H, creaseMat);
      addLineSeg(startX + totalW - fin, startY, startX + totalW - fin, startY + H, creaseMat);
    } else {
      // Dieline Túi 3 Biên / 3 Biên Zipper: Mặt Trước + Mặt Sau đặt cạnh nhau
      const totalW = W * 2;
      const startX = -totalW / 2;
      const startY = -H / 2;

      addPanel(startX, startY, totalW, H, panelMat, 0);
      // Các biên hàn 3 cạnh + miệng trên
      [startX, startX + W].forEach((px) => {
        addPanel(px, startY, sealMargin, H, sealZoneMat, 0.2);
        addPanel(px + W - sealMargin, startY, sealMargin, H, sealZoneMat, 0.2);
        addPanel(px, startY, W, sealMargin, sealZoneMat, 0.2);
        addPanel(px, startY + H - sealMargin, W, sealMargin, sealZoneMat, 0.2);
        if (typeId === 'three_side_zipper') {
          addLineSeg(px + sealMargin, startY + H - zipOffset, px + W - sealMargin, startY + H - zipOffset, zipMat);
        }
      });

      addRectOutline(startX, startY, totalW, H, cutMat, 0.8);
      addLineSeg(0, startY, 0, startY + H, creaseMat);
    }
  }

  focusCameraForDieline(typeId, W, H, G) {
    if (!this.camera || !this.controls) return;
    const span = (typeId === 'doypack_zipper') ? Math.max(W, H * 2 + G * 2) : Math.max(W * 2.2, H);
    const dist = Math.max(320, span * 1.45);
    this.camera.position.set(0, 0, dist);
    this.controls.target.set(0, 0, 0);
    this.controls.update();
  }

  /**
   * Chuyển góc nhìn Camera nhanh cho túi 3D
   */
  setCameraView(viewType) {
    if (!this.camera || !this.controls) return;
    const H = (this.lastRenderArgs && this.lastRenderArgs.bagParams) ? (Number(this.lastRenderArgs.bagParams.height) || 260) : 260;
    const W = (this.lastRenderArgs && this.lastRenderArgs.bagParams) ? (Number(this.lastRenderArgs.bagParams.width) || 180) : 180;
    const dist = Math.max(260, Math.max(W, H) * 1.55);
    const centerY = this.dielineMode ? 0 : H * 0.5;

    switch (viewType) {
      case 'front':
        this.camera.position.set(0, centerY, dist);
        break;
      case 'back':
        this.camera.position.set(0, centerY, -dist);
        break;
      case 'side':
        this.camera.position.set(dist, centerY, 0);
        break;
      case 'bottom':
        this.camera.position.set(0, -dist * 0.85, dist * 0.35);
        break;
      case 'iso':
      default:
        this.camera.position.set(dist * 0.65, centerY + dist * 0.25, dist * 0.82);
        break;
    }
    this.controls.target.set(0, centerY, 0);
    this.controls.update();
  }

  toggleXRay(forceState) {
    this.xrayMode = typeof forceState === 'boolean' ? forceState : !this.xrayMode;
    if (this.lastRenderArgs) {
      this.renderBag(this.lastRenderArgs.bagParams, this.lastRenderArgs.bagResult, this.lastRenderArgs.fruitInfo);
    }
    return this.xrayMode;
  }

  toggleDieline(forceState) {
    this.dielineMode = typeof forceState === 'boolean' ? forceState : !this.dielineMode;
    if (this.lastRenderArgs) {
      this.renderBag(this.lastRenderArgs.bagParams, this.lastRenderArgs.bagResult, this.lastRenderArgs.fruitInfo);
      if (!this.dielineMode) this.setCameraView('iso');
    }
    return this.dielineMode;
  }

  captureSnapshot() {
    if (!this.renderer || !this.scene || !this.camera) return null;
    this.renderer.render(this.scene, this.camera);
    return this.renderer.domElement.toDataURL('image/png');
  }

  updateOverlayHUD(bagParams, bagResult, zipOffset, sealMargin) {
    const typeNames = {
      doypack_zipper: 'Doypack Zipper (Đáy đứng)',
      three_side_seal: 'Túi 3 Biên Phẳng',
      three_side_zipper: 'Túi 3 Biên Zipper',
      pillow: 'Túi Gối (Hàn lưng)'
    };
    const titleEl = document.getElementById('bag3DTitleBadge');
    const dimEl = document.getElementById('bag3DDimBadge');
    const volEl = document.getElementById('bag3DVolBadge');
    const headEl = document.getElementById('bag3DHeadspaceBadge');

    if (titleEl) {
      titleEl.textContent = this.dielineMode
        ? `📐 Dieline: ${typeNames[bagParams.bagTypeId] || bagParams.bagTypeId}`
        : `📦 3D: ${typeNames[bagParams.bagTypeId] || bagParams.bagTypeId}`;
    }
    if (dimEl) {
      const gText = bagParams.bagTypeId === 'doypack_zipper' ? ` + G${bagParams.gusset}` : '';
      dimEl.textContent = `${bagParams.width}×${bagParams.height}${gText} mm`;
    }
    if (volEl) {
      volEl.textContent = `${bagResult.productVolume} / ${bagResult.maxBagVolume} ml (${bagResult.fillRatio}%)`;
    }
    if (headEl) {
      const usableH = Math.max(10, bagParams.height - (zipOffset > 0 ? zipOffset : sealMargin) - sealMargin);
      const freeMm = Math.max(0, Math.round(usableH * (1 - Math.min(1, bagResult.fillRatio / 100))));
      headEl.textContent = `Headspace ~${freeMm} mm`;
    }
  }

  handleResize() {
    if (!this.container || !this.camera || !this.renderer) return;
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    if (w > 0 && h > 0) {
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
    }
  }
}

window.BagVisualizer3D = BagVisualizer3D;

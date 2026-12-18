import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { findSceneSnapPoint } from '../core/snapEngine';
import type {
  CameraMode,
  CameraPreset,
  MeasurementRecord,
  ProjectedLabel,
  SnapResult,
  SnapType
} from '../types/model';

export interface ViewerCallbacks {
  onProjectedLabels?: (labels: ProjectedLabel[]) => void;
}

const SNAP_COLORS: Record<SnapType, number> = {
  vertex: 0x10b981, // emerald
  center: 0xec4899, // pink
  edge: 0x0284c7,   // sky
  axis: 0xf59e0b,   // amber
  surface: 0x6366f1 // indigo
};

export class ViewerEngine {
  private readonly container: HTMLElement;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly controls: OrbitControls;
  private readonly pmremGenerator: THREE.PMREMGenerator;
  private readonly envTexture: THREE.Texture;

  private readonly keyLight: THREE.DirectionalLight;
  private readonly groundPlane: THREE.Mesh;
  private gridHelper: THREE.GridHelper | null = null;

  private readonly modelContainer = new THREE.Group();
  private readonly selectionOverlayGroup = new THREE.Group();
  private readonly measurementGroup = new THREE.Group();
  private readonly previewGroup = new THREE.Group();

  private currentModelRoot: THREE.Object3D | null = null;
  private modelCenter = new THREE.Vector3(0, 0, 0);
  private modelRadius = 5;
  private modelMinY = 0;

  private measurements: MeasurementRecord[] = [];
  private pendingPointA: [number, number, number] | null = null;
  private hoverSnap: SnapResult | null = null;
  private proposedStartSnap: SnapResult | null = null;
  private proposedEndSnap: SnapResult | null = null;

  private cameraMode: CameraMode = 'orbit';
  private stationaryYaw = 0;
  private stationaryPitch = 0;
  private hiddenUuids = new Set<string>();

  private readonly markerSphereGeo = new THREE.SphereGeometry(1, 20, 16);
  private readonly markerMatA = new THREE.MeshBasicMaterial({
    color: 0xea580c,
    depthTest: false
  });
  private readonly markerMatB = new THREE.MeshBasicMaterial({
    color: 0x0284c7,
    depthTest: false
  });
  private readonly hoverMat = new THREE.MeshBasicMaterial({
    color: 0x10b981,
    depthTest: false
  });
  private readonly lineOverlayMat = new THREE.LineBasicMaterial({
    color: 0xea580c,
    depthTest: false,
    transparent: true,
    opacity: 0.96
  });
  private readonly linePreviewMat = new THREE.LineBasicMaterial({
    color: 0xf97316,
    depthTest: false,
    transparent: true,
    opacity: 0.82
  });
  private readonly guideLineMat = new THREE.LineBasicMaterial({
    color: 0x0284c7,
    depthTest: false,
    transparent: true,
    opacity: 0.78
  });
  private readonly guideAxisXMat = new THREE.LineBasicMaterial({
    color: 0xef4444,
    depthTest: false,
    transparent: true,
    opacity: 0.85
  });
  private readonly guideAxisYMat = new THREE.LineBasicMaterial({
    color: 0x22c55e,
    depthTest: false,
    transparent: true,
    opacity: 0.85
  });
  private readonly guideAxisZMat = new THREE.LineBasicMaterial({
    color: 0x3b82f6,
    depthTest: false,
    transparent: true,
    opacity: 0.85
  });

  private readonly selectionFillMat = new THREE.MeshBasicMaterial({
    color: 0x0ea5e9,
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
    side: THREE.DoubleSide
  });
  private readonly selectionEdgeMat = new THREE.LineBasicMaterial({
    color: 0x0284c7,
    transparent: true,
    opacity: 0.95
  });

  private readonly raycaster = new THREE.Raycaster();
  private readonly resizeObserver: ResizeObserver;
  private readonly callbacks: ViewerCallbacks;
  private animFrameId = 0;
  private disposed = false;
  private lastLabelSignature = '';

  constructor(container: HTMLElement, callbacks: ViewerCallbacks = {}) {
    this.container = container;
    this.callbacks = callbacks;

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xeef2f6);

    this.camera = new THREE.PerspectiveCamera(45, width / height, 0.01, 5000);
    this.camera.position.set(8, 6, 8);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance'
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';

    container.appendChild(this.renderer.domElement);

    // Offline procedural environment lighting (zero external HDRIs)
    this.pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.envTexture = this.pmremGenerator.fromScene(roomEnv, 0.04).texture;
    roomEnv.dispose();
    this.scene.environment = this.envTexture;
    this.scene.environmentIntensity = 0.55;

    // Balanced architectural lighting rig
    const hemiLight = new THREE.HemisphereLight(0xf6f9ff, 0xd8cfc4, 0.85);
    this.scene.add(hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xffffff, 1.35);
    this.keyLight.position.set(12, 18, 10);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(2048, 2048);
    this.keyLight.shadow.bias = -0.0004;
    this.keyLight.shadow.normalBias = 0.02;
    this.scene.add(this.keyLight);
    this.scene.add(this.keyLight.target);

    const fillLight = new THREE.DirectionalLight(0xe0ecff, 0.45);
    fillLight.position.set(-10, 8, -10);
    this.scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight(0xfff5e8, 0.3);
    rimLight.position.set(0, 6, -14);
    this.scene.add(rimLight);

    // Subtle ground shadow receiver
    const groundGeo = new THREE.PlaneGeometry(1, 1);
    const groundMat = new THREE.ShadowMaterial({ opacity: 0.14 });
    this.groundPlane = new THREE.Mesh(groundGeo, groundMat);
    this.groundPlane.rotation.x = -Math.PI / 2;
    this.groundPlane.receiveShadow = true;
    this.scene.add(this.groundPlane);

    // Strictly isolated scene groups
    this.modelContainer.name = '__ReadOnlyModelContainer';
    this.selectionOverlayGroup.name = '__SelectionOverlay';
    this.measurementGroup.name = '__MeasurementGroup';
    this.previewGroup.name = '__MeasurementPreview';

    this.scene.add(this.modelContainer);
    this.scene.add(this.selectionOverlayGroup);
    this.scene.add(this.measurementGroup);
    this.scene.add(this.previewGroup);

    // Smooth OrbitControls with desktop mouse + mobile touch pinch/pan/rotate
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.screenSpacePanning = true;
    this.controls.maxPolarAngle = Math.PI * 0.495;
    this.controls.minDistance = 0.05;
    this.controls.maxDistance = 2000;
    this.controls.touches = {
      ONE: THREE.TOUCH.ROTATE,
      TWO: THREE.TOUCH.DOLLY_PAN
    };

    this.rebuildGrid(20, 20, 0);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    this.startLoop();
  }

  private handleResize(): void {
    if (this.disposed) return;
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    this.lastLabelSignature = '';
  }

  private rebuildGrid(size: number, divisions: number, yPos: number): void {
    const wasVisible = this.gridHelper ? this.gridHelper.visible : true;
    if (this.gridHelper) {
      this.scene.remove(this.gridHelper);
      this.gridHelper.geometry.dispose();
      const mats = Array.isArray(this.gridHelper.material)
        ? this.gridHelper.material
        : [this.gridHelper.material];
      mats.forEach((m) => m.dispose());
    }
    const grid = new THREE.GridHelper(size, divisions, 0x94a3b8, 0xcbd5e1);
    grid.position.y = yPos;
    grid.visible = wasVisible;
    this.gridHelper = grid;
    this.scene.add(grid);

    this.groundPlane.position.y = yPos - 0.0005;
    this.groundPlane.scale.set(size * 2, size * 2, 1);
  }

  setModel(modelRoot: THREE.Object3D | null): void {
    // Clear previous model without mutating it
    this.modelContainer.clear();
    this.clearSelectionOverlay();
    this.currentModelRoot = modelRoot;

    if (!modelRoot) return;

    this.modelContainer.add(modelRoot);
    modelRoot.updateMatrixWorld(true);

    const box = new THREE.Box3().setFromObject(modelRoot);
    const sphere = new THREE.Sphere();
    box.getBoundingSphere(sphere);

    this.modelCenter.copy(sphere.center);
    this.modelRadius = Math.max(0.25, sphere.radius);
    this.modelMinY = Number.isFinite(box.min.y) ? box.min.y : 0;

    // Fit grid cleanly to model scale
    const span = Math.max(
      box.max.x - box.min.x,
      box.max.z - box.min.z,
      this.modelRadius * 2
    );
    const gridSize = Math.max(4, Math.ceil((span * 2.2) / 2) * 2);
    const divisions = Math.min(60, Math.max(10, Math.round(gridSize)));
    this.rebuildGrid(gridSize, divisions, this.modelMinY - 0.001);

    // Fit directional shadow camera frustum tightly around model
    const d = Math.max(2, this.modelRadius * 1.6);
    this.keyLight.position.set(
      this.modelCenter.x + d * 1.2,
      this.modelCenter.y + d * 1.8,
      this.modelCenter.z + d * 1.1
    );
    this.keyLight.target.position.copy(this.modelCenter);
    this.keyLight.target.updateMatrixWorld();

    const cam = this.keyLight.shadow.camera;
    cam.left = -d;
    cam.right = d;
    cam.top = d;
    cam.bottom = -d;
    cam.near = 0.1;
    cam.far = d * 6;
    cam.updateProjectionMatrix();

    this.frameModel();
  }

  frameModel(): void {
    this.setCameraPreset('iso');
  }

  setCameraPreset(preset: CameraPreset): void {
    const r = this.modelRadius;
    const fovRad = THREE.MathUtils.degToRad(this.camera.fov);
    const dist = (r / Math.sin(fovRad / 2)) * 0.95;
    const c = this.modelCenter;

    this.camera.near = Math.max(0.005, r * 0.002);
    this.camera.far = Math.max(500, r * 100);
    this.camera.updateProjectionMatrix();

    this.controls.minDistance = Math.max(0.02, r * 0.02);
    this.controls.maxDistance = Math.max(50, r * 20);

    if (preset === 'top') {
      this.camera.position.set(c.x, c.y + dist, c.z + 0.001);
    } else if (preset === 'front') {
      this.camera.position.set(c.x, c.y + r * 0.12, c.z + dist);
    } else if (preset === 'right') {
      this.camera.position.set(c.x + dist, c.y + r * 0.12, c.z);
    } else {
      const k = dist / Math.sqrt(3);
      this.camera.position.set(c.x + k, c.y + k * 0.82, c.z + k);
    }

    this.controls.target.copy(c);
    if (this.cameraMode === 'stationary') {
      this.syncStationaryAnglesFromCamera();
    } else {
      this.controls.update();
    }
    this.lastLabelSignature = '';
  }

  private syncStationaryAnglesFromCamera(): void {
    const euler = new THREE.Euler(0, 0, 0, 'YXZ').setFromQuaternion(
      this.camera.quaternion,
      'YXZ'
    );
    this.stationaryYaw = euler.y;
    this.stationaryPitch = THREE.MathUtils.clamp(
      euler.x,
      -Math.PI * 0.47,
      Math.PI * 0.47
    );
  }

  setCameraMode(mode: CameraMode): void {
    if (this.cameraMode === mode) return;
    this.cameraMode = mode;

    if (mode === 'stationary') {
      this.controls.enabled = false;
      this.syncStationaryAnglesFromCamera();
      this.camera.fov = 55;
      this.camera.updateProjectionMatrix();
    } else {
      const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(
        this.camera.quaternion
      );
      const dist = Math.max(
        1,
        this.camera.position.distanceTo(this.modelCenter) * 0.65
      );
      this.controls.target.copy(this.camera.position).addScaledVector(forward, dist);
      this.camera.fov = 45;
      this.camera.updateProjectionMatrix();
      this.controls.enabled = true;
      this.controls.update();
    }
    this.lastLabelSignature = '';
  }

  setControlsEnabled(enabled: boolean): void {
    if (this.cameraMode === 'orbit') {
      this.controls.enabled = enabled;
    }
  }

  setTouchSingleFingerOrbit(enabled: boolean): void {
    this.controls.touches = {
      ONE: enabled ? THREE.TOUCH.ROTATE : null,
      TWO: THREE.TOUCH.DOLLY_PAN
    };
  }

  rotateStationary(deltaX: number, deltaY: number): void {
    if (this.cameraMode !== 'stationary') return;
    const sensitivity = 0.0038;
    this.stationaryYaw -= deltaX * sensitivity;
    this.stationaryPitch = THREE.MathUtils.clamp(
      this.stationaryPitch - deltaY * sensitivity,
      -Math.PI * 0.47,
      Math.PI * 0.47
    );
    const euler = new THREE.Euler(
      this.stationaryPitch,
      this.stationaryYaw,
      0,
      'YXZ'
    );
    this.camera.quaternion.setFromEuler(euler);
    this.lastLabelSignature = '';
  }

  zoomStationaryFov(deltaFov: number): void {
    if (this.cameraMode !== 'stationary') return;
    this.camera.fov = THREE.MathUtils.clamp(this.camera.fov + deltaFov, 20, 90);
    this.camera.updateProjectionMatrix();
    this.lastLabelSignature = '';
  }

  setStationaryPosition(point: [number, number, number], eyeHeight = 1.65): void {
    this.camera.position.set(point[0], point[1] + eyeHeight, point[2]);
    if (this.cameraMode === 'stationary') {
      const euler = new THREE.Euler(
        this.stationaryPitch,
        this.stationaryYaw,
        0,
        'YXZ'
      );
      this.camera.quaternion.setFromEuler(euler);
    }
    this.lastLabelSignature = '';
  }

  moveStationaryToInterior(): void {
    const eyeY = this.modelMinY + Math.min(1.65, Math.max(0.6, this.modelRadius * 0.5));
    this.camera.position.set(this.modelCenter.x, eyeY, this.modelCenter.z);
    if (this.cameraMode === 'stationary') {
      this.stationaryPitch = 0;
      const euler = new THREE.Euler(0, this.stationaryYaw, 0, 'YXZ');
      this.camera.quaternion.setFromEuler(euler);
    }
    this.lastLabelSignature = '';
  }

  focusOnPoint(point: [number, number, number]): void {
    const target = new THREE.Vector3(...point);
    if (this.cameraMode === 'stationary') {
      this.camera.lookAt(target);
      this.syncStationaryAnglesFromCamera();
      this.lastLabelSignature = '';
      return;
    }
    const offset = this.camera.position.clone().sub(this.controls.target);
    this.controls.target.copy(target);
    this.camera.position.copy(target).add(offset);
    this.controls.update();
    this.lastLabelSignature = '';
  }

  setGridVisible(visible: boolean): void {
    if (this.gridHelper) {
      this.gridHelper.visible = visible;
    }
  }

  setShadowsEnabled(enabled: boolean): void {
    this.renderer.shadowMap.enabled = enabled;
    this.keyLight.castShadow = enabled;
    this.groundPlane.visible = enabled;
    this.renderer.shadowMap.needsUpdate = true;
  }

  private clearSelectionOverlay(): void {
    for (const child of [...this.selectionOverlayGroup.children]) {
      this.selectionOverlayGroup.remove(child);
      if (child instanceof THREE.LineSegments) {
        child.geometry.dispose();
      }
      // Note: Mesh overlay shares read-only geometry with model mesh; do NOT dispose it!
    }
  }

  setHiddenUuids(hiddenUuids: Set<string>): void {
    this.hiddenUuids = new Set(hiddenUuids);
    if (!this.currentModelRoot) return;
    this.currentModelRoot.traverse((obj) => {
      if (obj === this.currentModelRoot) return;
      obj.visible = !this.hiddenUuids.has(obj.uuid);
    });
  }

  setSelectedObjects(objects: THREE.Object3D[]): void {
    this.clearSelectionOverlay();
    if (!objects || objects.length === 0) return;

    const visitedMeshes = new Set<string>();
    for (const object of objects) {
      object.updateWorldMatrix(true, true);
      object.traverse((node) => {
        const mesh = node as THREE.Mesh;
        if (!mesh.isMesh || !mesh.geometry) return;
        if (!this.isObjectVisibleInTree(mesh)) return;
        if (visitedMeshes.has(mesh.uuid)) return;
        visitedMeshes.add(mesh.uuid);

        const overlayMesh = new THREE.Mesh(mesh.geometry, this.selectionFillMat);
        overlayMesh.matrixAutoUpdate = false;
        overlayMesh.matrix.copy(mesh.matrixWorld);
        overlayMesh.renderOrder = 10;
        this.selectionOverlayGroup.add(overlayMesh);

        const edgesGeo = new THREE.EdgesGeometry(mesh.geometry, 15);
        const edgeLines = new THREE.LineSegments(edgesGeo, this.selectionEdgeMat);
        edgeLines.matrixAutoUpdate = false;
        edgeLines.matrix.copy(mesh.matrixWorld);
        edgeLines.renderOrder = 11;
        this.selectionOverlayGroup.add(edgeLines);
      });
    }
  }

  setMeasurements(records: MeasurementRecord[]): void {
    this.measurements = records;
    this.rebuildMeasurementGroup();
    this.lastLabelSignature = '';
  }

  setPendingPointA(pointA: [number, number, number] | null): void {
    this.pendingPointA = pointA;
    this.rebuildPreviewGroup();
    this.lastLabelSignature = '';
  }

  setHoverSnap(snap: SnapResult | null): void {
    this.hoverSnap = snap;
    this.rebuildPreviewGroup();
    this.lastLabelSignature = '';
  }

  setProposedMeasurement(start: SnapResult | null, end: SnapResult | null): void {
    this.proposedStartSnap = start;
    this.proposedEndSnap = end;
    this.rebuildPreviewGroup();
    this.lastLabelSignature = '';
  }

  private rebuildMeasurementGroup(): void {
    for (const child of [...this.measurementGroup.children]) {
      this.measurementGroup.remove(child);
      if (child instanceof THREE.Line) {
        child.geometry.dispose();
      }
    }

    for (const m of this.measurements) {
      const pA = new THREE.Vector3(...m.pointA);
      const pB = new THREE.Vector3(...m.pointB);

      const lineGeo = new THREE.BufferGeometry().setFromPoints([pA, pB]);
      const line = new THREE.Line(lineGeo, this.lineOverlayMat);
      line.renderOrder = 998;
      this.measurementGroup.add(line);

      const markerA = new THREE.Mesh(this.markerSphereGeo, this.markerMatA);
      markerA.position.copy(pA);
      markerA.renderOrder = 999;
      markerA.userData.isDynamicMarker = true;
      this.measurementGroup.add(markerA);

      const markerB = new THREE.Mesh(this.markerSphereGeo, this.markerMatB);
      markerB.position.copy(pB);
      markerB.renderOrder = 999;
      markerB.userData.isDynamicMarker = true;
      this.measurementGroup.add(markerB);
    }
  }

  private addGuideLine(snap: SnapResult | null): void {
    if (!snap?.guideSegment) return;
    const [a, b] = snap.guideSegment;
    const geo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(...a),
      new THREE.Vector3(...b)
    ]);
    let mat = this.guideLineMat;
    if (snap.type === 'axis') {
      if (snap.axisLabel === 'X') mat = this.guideAxisXMat;
      else if (snap.axisLabel === 'Y') mat = this.guideAxisYMat;
      else if (snap.axisLabel === 'Z') mat = this.guideAxisZMat;
      else mat = this.guideLineMat;
    } else {
      this.guideLineMat.color.setHex(SNAP_COLORS[snap.type]);
      mat = this.guideLineMat;
    }
    const line = new THREE.Line(geo, mat);
    line.renderOrder = 997;
    this.previewGroup.add(line);
  }

  private rebuildPreviewGroup(): void {
    for (const child of [...this.previewGroup.children]) {
      this.previewGroup.remove(child);
      if (child instanceof THREE.Line) {
        child.geometry.dispose();
      }
    }

    if (this.proposedStartSnap) {
      if (!this.proposedEndSnap) {
        this.addGuideLine(this.proposedStartSnap);
      }
      const pA = new THREE.Vector3(...this.proposedStartSnap.point);
      const startMat = this.proposedEndSnap ? this.markerMatA : this.hoverMat;
      if (!this.proposedEndSnap) {
        this.hoverMat.color.setHex(SNAP_COLORS[this.proposedStartSnap.type]);
      }
      const markerA = new THREE.Mesh(this.markerSphereGeo, startMat);
      markerA.position.copy(pA);
      markerA.renderOrder = 1000;
      markerA.userData.isDynamicMarker = true;
      markerA.userData.scaleMultiplier = 1.25;
      this.previewGroup.add(markerA);

      if (this.proposedEndSnap) {
        this.addGuideLine(this.proposedEndSnap);
        const pB = new THREE.Vector3(...this.proposedEndSnap.point);
        const lineGeo = new THREE.BufferGeometry().setFromPoints([pA, pB]);
        const previewLine = new THREE.Line(lineGeo, this.linePreviewMat);
        previewLine.renderOrder = 998;
        this.previewGroup.add(previewLine);

        this.hoverMat.color.setHex(SNAP_COLORS[this.proposedEndSnap.type]);
        const markerB = new THREE.Mesh(this.markerSphereGeo, this.hoverMat);
        markerB.position.copy(pB);
        markerB.renderOrder = 1000;
        markerB.userData.isDynamicMarker = true;
        markerB.userData.scaleMultiplier = 1.25;
        this.previewGroup.add(markerB);
      }
      return;
    }

    if (this.pendingPointA) {
      const pA = new THREE.Vector3(...this.pendingPointA);
      const markerA = new THREE.Mesh(this.markerSphereGeo, this.markerMatA);
      markerA.position.copy(pA);
      markerA.renderOrder = 999;
      markerA.userData.isDynamicMarker = true;
      this.previewGroup.add(markerA);

      if (this.hoverSnap) {
        const pB = new THREE.Vector3(...this.hoverSnap.point);
        const lineGeo = new THREE.BufferGeometry().setFromPoints([pA, pB]);
        const previewLine = new THREE.Line(lineGeo, this.linePreviewMat);
        previewLine.renderOrder = 998;
        this.previewGroup.add(previewLine);
      }
    }

    if (this.hoverSnap) {
      this.addGuideLine(this.hoverSnap);
      this.hoverMat.color.setHex(SNAP_COLORS[this.hoverSnap.type]);
      const cursor = new THREE.Mesh(this.markerSphereGeo, this.hoverMat);
      cursor.position.set(...this.hoverSnap.point);
      cursor.renderOrder = 1000;
      cursor.userData.isDynamicMarker = true;
      cursor.userData.scaleMultiplier = 1.15;
      this.previewGroup.add(cursor);
    }
  }

  private isObjectVisibleInTree(obj: THREE.Object3D): boolean {
    let curr: THREE.Object3D | null = obj;
    while (curr && curr !== this.currentModelRoot) {
      if (!curr.visible || this.hiddenUuids.has(curr.uuid)) {
        return false;
      }
      curr = curr.parent;
    }
    return true;
  }

  raycastMesh(clientX: number, clientY: number): THREE.Intersection | null {
    if (!this.currentModelRoot) return null;
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;

    const ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ndcY = -((clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), this.camera);
    const hits = this.raycaster.intersectObject(this.currentModelRoot, true);
    for (const hit of hits) {
      if ((hit.object as THREE.Mesh).isMesh && this.isObjectVisibleInTree(hit.object)) {
        return hit;
      }
    }
    return null;
  }

  private collectVisibleMeshes(): THREE.Mesh[] {
    const meshes: THREE.Mesh[] = [];
    if (!this.currentModelRoot) return meshes;
    const visit = (obj: THREE.Object3D) => {
      if (obj !== this.currentModelRoot && (!obj.visible || this.hiddenUuids.has(obj.uuid))) {
        return;
      }
      const mesh = obj as THREE.Mesh;
      if (mesh.isMesh && mesh.geometry) {
        meshes.push(mesh);
      }
      for (const child of obj.children) {
        visit(child);
      }
    };
    visit(this.currentModelRoot);
    return meshes;
  }

  projectWorldPoint(point: [number, number, number]): {
    x: number;
    y: number;
    visible: boolean;
  } {
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    const proj = new THREE.Vector3(...point).project(this.camera);
    const visible = proj.z >= -1 && proj.z <= 1;
    return {
      x: (proj.x * 0.5 + 0.5) * width,
      y: (-proj.y * 0.5 + 0.5) * height,
      visible
    };
  }

  snapAtClientPos(
    clientX: number,
    clientY: number,
    snapEnabled: boolean,
    snapRadiusPx = 16,
    referencePoint: [number, number, number] | null = null
  ): SnapResult | null {
    if (!this.currentModelRoot) return null;
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;

    const cursorX = clientX - rect.left;
    const cursorY = clientY - rect.top;
    const ndcX = (cursorX / rect.width) * 2 - 1;
    const ndcY = -(cursorY / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), this.camera);
    const hits = this.raycaster.intersectObject(this.currentModelRoot, true);
    let hit: THREE.Intersection | null = null;
    for (const candidate of hits) {
      if (
        (candidate.object as THREE.Mesh).isMesh &&
        this.isObjectVisibleInTree(candidate.object)
      ) {
        hit = candidate;
        break;
      }
    }

    const visibleMeshes = this.collectVisibleMeshes();
    return findSceneSnapPoint({
      ray: this.raycaster.ray,
      cursorX,
      cursorY,
      camera: this.camera,
      viewportWidth: rect.width,
      viewportHeight: rect.height,
      hit,
      visibleMeshes,
      snapEnabled,
      snapRadiusPx,
      referencePoint,
      fallbackPlaneY: this.modelMinY,
      fallbackCenter: this.modelCenter
    });
  }

  private updateDynamicMarkerScales(): void {
    const updateGroup = (group: THREE.Group) => {
      for (const child of group.children) {
        if (!child.userData.isDynamicMarker) continue;
        const dist = this.camera.position.distanceTo(child.position);
        const mult = (child.userData.scaleMultiplier as number) || 1;
        const radius = Math.max(0.004, dist * 0.0085 * mult);
        child.scale.setScalar(radius);
      }
    };
    updateGroup(this.measurementGroup);
    updateGroup(this.previewGroup);
  }

  private projectMidpoints(): void {
    if (!this.callbacks.onProjectedLabels) return;
    const width = this.container.clientWidth;
    const height = this.container.clientHeight;
    if (width <= 0 || height <= 0) return;

    const labels: ProjectedLabel[] = [];
    const mid = new THREE.Vector3();

    const addProjected = (id: string, pA: [number, number, number], pB: [number, number, number]) => {
      mid.set(
        (pA[0] + pB[0]) * 0.5,
        (pA[1] + pB[1]) * 0.5,
        (pA[2] + pB[2]) * 0.5
      );
      mid.project(this.camera);
      const visible = mid.z >= -1 && mid.z <= 1;
      labels.push({
        id,
        x: Math.round((mid.x * 0.5 + 0.5) * width),
        y: Math.round((-mid.y * 0.5 + 0.5) * height),
        visible
      });
    };

    for (const m of this.measurements) {
      addProjected(m.id, m.pointA, m.pointB);
    }
    if (this.proposedStartSnap && this.proposedEndSnap) {
      addProjected(
        '__preview__',
        this.proposedStartSnap.point,
        this.proposedEndSnap.point
      );
    } else if (this.pendingPointA && this.hoverSnap) {
      addProjected('__preview__', this.pendingPointA, this.hoverSnap.point);
    }

    const sig = labels.map((l) => `${l.id}:${l.x},${l.y},${l.visible ? 1 : 0}`).join('|');
    if (sig !== this.lastLabelSignature) {
      this.lastLabelSignature = sig;
      this.callbacks.onProjectedLabels(labels);
    }
  }

  private startLoop(): void {
    const tick = () => {
      if (this.disposed) return;
      this.animFrameId = requestAnimationFrame(tick);
      if (this.cameraMode === 'orbit') {
        this.controls.update();
      }
      this.updateDynamicMarkerScales();
      this.renderer.render(this.scene, this.camera);
      this.projectMidpoints();
    };
    tick();
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.animFrameId);
    this.resizeObserver.disconnect();
    this.controls.dispose();

    this.clearSelectionOverlay();
    this.measurementGroup.clear();
    this.previewGroup.clear();
    this.modelContainer.clear();

    this.markerSphereGeo.dispose();
    this.markerMatA.dispose();
    this.markerMatB.dispose();
    this.hoverMat.dispose();
    this.lineOverlayMat.dispose();
    this.linePreviewMat.dispose();
    this.guideLineMat.dispose();
    this.guideAxisXMat.dispose();
    this.guideAxisYMat.dispose();
    this.guideAxisZMat.dispose();
    this.selectionFillMat.dispose();
    this.selectionEdgeMat.dispose();
    this.groundPlane.geometry.dispose();
    (this.groundPlane.material as THREE.Material).dispose();
    if (this.gridHelper) {
      this.gridHelper.geometry.dispose();
      const mats = Array.isArray(this.gridHelper.material)
        ? this.gridHelper.material
        : [this.gridHelper.material];
      mats.forEach((m) => m.dispose());
    }

    this.envTexture.dispose();
    this.pmremGenerator.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}

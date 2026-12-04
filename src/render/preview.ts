import { Color, DirectionalLight, HemisphereLight, Light, Mesh, PerspectiveCamera, PointLight, Scene, Vector2, type Material, type WebGLRenderer } from 'three';
import type { Piece } from '../core/polygon';
import type { TreeAtlas } from './textures';
import { FINE, woodGeometry } from './woodGeometry';

const HEIGHT = 0.16;

/** Vitrin resimleri. Oyunun kendi ahşap shader'ı ve çizim yüzeyi kullanılır, ikinci WebGL bağlamı açılmaz. */
export class Preview {
  private scene = new Scene();
  private camera = new PerspectiveCamera(30, 1, 0.05, 5);

  constructor(private renderer: WebGLRenderer, main: Scene, private wood: Material, private atlas: TreeAtlas) {
    // Işık sayısı ve türü aynı kalmalı; yoksa shader yeniden derlenir.
    main.traverse((o) => {
      if (!(o instanceof Light)) return;
      const l = o.clone();
      if (l instanceof DirectionalLight) { l.color.set('#ffe6c4'); l.intensity = 3.2; l.position.set(-1, 1.6, 0.8); }
      else if (l instanceof HemisphereLight) { l.color.set('#fff1de'); l.groundColor.set('#4a3524'); l.intensity = 1.6; }
      else if (l instanceof PointLight) l.intensity = 0;
      this.scene.add(l);
    });
    this.scene.fog = main.fog;
    this.scene.background = new Color('#17120e');
    this.camera.position.set(0.12, 0.52, 0.5);
    this.camera.lookAt(0, 0, 0);
  }

  draw(canvas: HTMLCanvasElement, piece: Piece) {
    const { renderer: r } = this, size = r.getSize(new Vector2()), ratio = r.getPixelRatio();
    const s = Math.min(160, size.x, size.y), px = Math.floor(s * ratio);
    if (piece.tree.born) this.atlas.mark(piece.tree, piece.tree.born);
    const mesh = new Mesh(woodGeometry({ ...piece, span: [piece.span[1] - HEIGHT, piece.span[1]] }, this.atlas.row(piece.tree), FINE), this.wood);
    this.scene.add(mesh);
    r.setViewport(0, 0, s, s);
    r.render(this.scene, this.camera);
    canvas.width = canvas.height = px;
    // Aynı görev içinde kopyalanır; oyun bir sonraki karede yüzeyi yeniden çizer.
    canvas.getContext('2d')!.drawImage(r.domElement, 0, r.domElement.height - px, px, px, 0, 0, px, px);
    r.setViewport(0, 0, size.x, size.y);
    this.scene.remove(mesh);
    mesh.geometry.dispose();
  }
}

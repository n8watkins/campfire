// Reads a face from camera pictures, away from the drawing thread. Pictures come in, numbers go out, and nothing in here leaves the device.
const home = self.location.origin,
  HOME = new URL('../vendor/mediapipe-1.5.0', self.location.href).href,
  real = self.fetch.bind(self);
// The face library reports on its own use to its maker. Here it may only read its own files. (The server's content policy says the same.)
self.fetch = (u, o) =>
  new URL(u?.url || u, self.location.href).origin === home && (o?.method || 'GET') === 'GET'
    ? real(u, o)
    : Promise.reject(new TypeError('Nothing leaves the camp.'));

const err = console.error.bind(console);
console.error = (...a) => {
  if (!/^(INFO|I\d{4}|W\d{4})/.test(a[0])) err(...a);
}; // the library chats on the error channel
let mark = null,
  map = null,
  names = [],
  last = 0;
async function open(shapes) {
  const { FilesetResolver, FaceLandmarker } = await import(HOME + '/vision_bundle.mjs');
  names = shapes;
  mark = await FaceLandmarker.createFromOptions(await FilesetResolver.forVisionTasks(HOME, true), {
    baseOptions: { modelAssetPath: HOME + '/face_landmarker.task', delegate: 'CPU' },
    canvas: new OffscreenCanvas(1, 1),
    runningMode: 'VIDEO',
    numFaces: 1,
    outputFaceBlendshapes: true,
    outputFacialTransformationMatrixes: true,
  });
  mark.detectForVideo(new ImageData(64, 64), (last = performance.now())); // the first look is slow: get it over with
}
function look(img) {
  const t = (last = Math.max(last + 1, performance.now())),
    r = mark.detectForVideo(img, t),
    c = r.faceBlendshapes?.[0]?.categories,
    m = r.facialTransformationMatrixes?.[0]?.data;
  if (!c || !m) return postMessage({ t: 'none', ms: performance.now() - t });
  map ??= names.map(n => c.findIndex(k => k.categoryName.toLowerCase() === n.toLowerCase()));
  const s = Float32Array.from(map, i => (i < 0 ? 0 : c[i].score));
  postMessage({ t: 'face', s, m: Float32Array.from(m), ms: performance.now() - t }, [s.buffer]);
}
onmessage = async ({ data: d }) => {
  try {
    if (d.shapes) {
      await open(d.shapes);
      postMessage({ t: 'ready' });
    } else if (mark) look(d.img);
  } catch (e) {
    postMessage({ t: 'bad', why: String(e?.message || e) });
  } finally {
    d.img?.close();
  }
};

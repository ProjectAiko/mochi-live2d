// Only defer copies onto the final canvas. Masks, shadows and expression
// sheets must finish immediately because their scratch buffers are reused.
// Each queued source is a stable image, a per-layer canvas or a distinct
// atlas tile until this frame is flushed.
export function createLayerBatch(target) {
  const layers = [];
  return {
    canvas: target.canvas,
    save: target.save.bind(target),
    restore: target.restore.bind(target),
    translate: target.translate.bind(target),
    rotate: target.rotate.bind(target),
    scale: target.scale.bind(target),
    transform: target.transform.bind(target),
    getTransform: target.getTransform.bind(target),
    resetTransform: target.resetTransform.bind(target),
    get globalAlpha() {
      return target.globalAlpha;
    },
    set globalAlpha(value) {
      target.globalAlpha = value;
    },
    drawImage(...args) {
      layers.push({ transform: target.getTransform(), alpha: target.globalAlpha, args });
    },
    flush() {
      target.save();
      try {
        for (const { transform, alpha, args } of layers) {
          target.setTransform(transform);
          target.globalAlpha = alpha;
          target.drawImage(...args);
        }
      } finally {
        target.restore();
        layers.length = 0;
      }
    },
  };
}

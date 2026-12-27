// Shared indexed topology in bind coordinates. Extend the grid only if a
// manually offset layer extends beyond the calibrated region.
export function grid({ xs, ys }, bounds) {
  function extend(lines, lo, hi) {
    return [
      ...(lo < lines[0] ? [lo] : []),
      ...lines,
      ...(hi > lines.at(-1) ? [hi] : []),
    ];
  }
  if (bounds) {
    xs = extend(xs, bounds[0], bounds[2]);
    ys = extend(ys, bounds[1], bounds[3]);
  }
  const uv = [],
    triangles = [];
  for (const [j, y] of ys.entries())
    for (const [i, x] of xs.entries()) {
      const k = uv.length;
      uv.push([x, y]);
      if (i && j) {
        const a = k - xs.length - 1;
        triangles.push([a, a + 1, k], [a, k, k - 1]);
      }
    }
  return { uv, triangles };
}
/** Adds lines to those of a grid until it holds a picture that is larger than the one it was made for. */
export function cover({ xs, ys }, { x, y, width, height }, step = 40) {
  const beyond = (from, to) => {
    const count = Math.max(0, Math.ceil(Math.abs(to - from) / step));
    return Array.from({ length: count }, (_, i) => from + ((to - from) * (i + 1)) / count);
  };
  const reach = (lines, lo, hi) => [
    ...beyond(lines[0], Math.min(lines[0], lo)).reverse(), ...lines, ...beyond(lines.at(-1), Math.max(lines.at(-1), hi)),
  ];
  return { xs: reach(xs, x, x + width), ys: reach(ys, y, y + height) };
}
export const area = ([x, y], [u, v], [a, b]) =>
  (u - x) * (b - y) - (v - y) * (a - x);
export function deform(grid, project) {
  return { ...grid, vertices: grid.uv.map(([x, y]) => project(x, y)) };
}
// Finds where a deformed grid shows a place. Beyond the edge of the grid,
// its outermost cells go on.
export function follow({ xs, ys }, vertices) {
  const cell = (lines, v) => {
    let i = 0;
    while (i < lines.length - 2 && v >= lines[i + 1]) i++;
    return i;
  };
  return (x, y) => {
    const i = cell(xs, x),
      j = cell(ys, y),
      s = (x - xs[i]) / (xs[i + 1] - xs[i]),
      t = (y - ys[j]) / (ys[j + 1] - ys[j]),
      k = j * xs.length + i;
    // Every cell consists of two triangles, see grid().
    const a = vertices[k],
      b = vertices[s >= t ? k + 1 : k + xs.length],
      c = vertices[k + xs.length + 1],
      m = Math.max(s, t),
      n = Math.min(s, t);
    return [a[0] + m * (b[0] - a[0]) + n * (c[0] - b[0]), a[1] + m * (b[1] - a[1]) + n * (c[1] - b[1])];
  };
}
// Rasterize directly into a reusable RGBA buffer. Shared pixel centres are
// overwritten, never alpha blended twice along triangle boundaries.
export function rasterize(mesh, source, srcX, srcY, out, left, top) {
  const { uv, vertices, triangles } = mesh;
  const { width: w, height: h, data: src } = source;
  const { width: stride, height: rows, data: dst } = out;
  dst.fill(0);
  for (const [i, j, k] of triangles) {
    const a = vertices[i],
      b = vertices[j],
      c = vertices[k],
      det = area(a, b, c);
    if (det <= 1e-7) continue;
    const minX = Math.max(left, Math.ceil(Math.min(a[0], b[0], c[0]) - 0.5));
    const maxX = Math.min(
      left + stride - 1,
      Math.floor(Math.max(a[0], b[0], c[0]) - 0.5),
    );
    const minY = Math.max(top, Math.ceil(Math.min(a[1], b[1], c[1]) - 0.5));
    const maxY = Math.min(
      top + rows - 1,
      Math.floor(Math.max(a[1], b[1], c[1]) - 0.5),
    );
    if (minX > maxX || minY > maxY) continue;
    const bx = (c[1] - a[1]) / det,
      by = (a[0] - c[0]) / det,
      cx = (a[1] - b[1]) / det,
      cy = (b[0] - a[0]) / det;
    const [u, v] = uv[i],
      du = uv[j][0] - u,
      dv = uv[j][1] - v,
      eu = uv[k][0] - u,
      ev = uv[k][1] - v;
    for (let y = minY; y <= maxY; y++) {
      let beta = (minX + 0.5 - a[0]) * bx + (y + 0.5 - a[1]) * by;
      let gamma = (minX + 0.5 - a[0]) * cx + (y + 0.5 - a[1]) * cy;
      for (let x = minX; x <= maxX; x++, beta += bx, gamma += cx) {
        if (beta < -1e-7 || gamma < -1e-7 || beta + gamma > 1.0000001) continue;
        const sx = u - srcX - 0.5 + beta * du + gamma * eu,
          sy = v - srcY - 0.5 + beta * dv + gamma * ev;
        if (sx < 0 || sy < 0 || sx >= w - 1 || sy >= h - 1) continue;
        const ix = Math.floor(sx),
          iy = Math.floor(sy),
          tx = sx - ix,
          ty = sy - iy;
        const start = (iy * w + ix) * 4,
          next = start + w * 4,
          d = ((y - top) * stride + x - left) * 4;
        // Bilinear filtering in premultiplied alpha preserves dark line art.
        const m = (1 - ty) * (1 - tx) * src[start + 3],
          n = (1 - ty) * tx * src[start + 7],
          o = ty * (1 - tx) * src[next + 3],
          r = ty * tx * src[next + 7];
        const alpha = m + n + o + r;
        if (alpha < 0.5) continue;
        dst[d + 3] = alpha;
        for (let l = 0; l < 3; l++)
          dst[d + l] =
            (src[start + l] * m +
              src[start + l + 4] * n +
              src[next + l] * o +
              src[next + l + 4] * r) /
            alpha;
      }
    }
  }
}

const VERT_SRC = `#version 300 es
precision highp float;
layout(location = 0) in vec2 a_pos;
layout(location = 1) in vec2 a_uv;
uniform vec4 u_viewport;
uniform vec4 u_src;
out vec2 v_uv;
void main() {
  float nx = (a_pos.x - u_viewport.x) * u_viewport.z * 2.0 - 1.0;
  float ny = 1.0 - (a_pos.y - u_viewport.y) * u_viewport.w * 2.0;
  gl_Position = vec4(nx, ny, 0.0, 1.0);
  v_uv = (a_uv - u_src.xy) * u_src.zw;
}`;

const FRAG_SRC = `#version 300 es
precision highp float;
uniform sampler2D u_tex;
uniform vec2 u_texSize;
in vec2 v_uv;
out vec4 outColor;
void main() {
  vec2 px = v_uv * u_texSize - 0.5;
  if (px.x < 0.0 || px.y < 0.0 || px.x >= u_texSize.x - 1.0 || px.y >= u_texSize.y - 1.0) {
    discard;
  }
  vec4 tex = texture(u_tex, v_uv);
  if (tex.a < 0.0019607843) {
    discard;
  }
  outColor = tex;
}`;

// Share one WebGL2 context per canvas factory so all surfaces render on the GPU
// without exhausting browser WebGL context limits.
const glBackends = new WeakMap();

// The atlas has room for the template. A character with larger pictures gets a larger one, but not one that a phone could not
// hold.
const ATLAS = 2048;
const LARGEST_ATLAS = 4096;
// Changing its size empties a canvas, so this waits until nothing of the last frame is needed any longer.
function growAtlas(backend) {
  const size = Math.min(backend.canvas.width * 2, LARGEST_ATLAS, backend.maxTex);
  if (!backend.isFull || size <= backend.canvas.width) return;
  backend.canvas.width = backend.canvas.height = size;
  backend.isFull = false;
}

function resetAtlas(backend) {
  backend.packX = 1;
  backend.packY = 1;
  backend.rowH = 0;
  backend.frameCleared = false;
}

export function beginWebGLFrame(makeCanvas) {
  const backend = getWebGL2(makeCanvas);
  if (!backend || backend.lost || backend.gl.isContextLost?.()) return false;
  growAtlas(backend);
  resetAtlas(backend);
  return true;
}

function compileShader(gl, type, source) {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

function getWebGL2(makeCanvas) {
  if (glBackends.has(makeCanvas)) return glBackends.get(makeCanvas);
  let backend = null;
  try {
    // Room for the full rear hair, torso and face, plus the expression tiles.
    const canvas = makeCanvas(ATLAS, ATLAS);
    const gl = canvas?.getContext?.('webgl2', {
      alpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      premultipliedAlpha: true,
      preserveDrawingBuffer: false,
      powerPreference: 'high-performance',
    });
    if (gl) {
      const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
      const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
      const program = vs && fs ? gl.createProgram() : null;
      if (program) {
        gl.attachShader(program, vs);
        gl.attachShader(program, fs);
        gl.linkProgram(program);
        gl.deleteShader(vs);
        gl.deleteShader(fs);
        if (gl.getProgramParameter(program, gl.LINK_STATUS)) {
          const vao = gl.createVertexArray();
          const vbo = gl.createBuffer();
          const ibo = gl.createBuffer();
          gl.bindVertexArray(vao);
          gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
          gl.enableVertexAttribArray(0);
          gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 16, 0);
          gl.enableVertexAttribArray(1);
          gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 16, 8);
          gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
          gl.useProgram(program);
          gl.uniform1i(gl.getUniformLocation(program, 'u_tex'), 0);
          gl.disable(gl.BLEND);
          gl.disable(gl.DEPTH_TEST);
          // Positive-area model triangles become CW after flipping Y into NDC;
          // cull inverted triangles to match the CPU rasterizer.
          gl.enable(gl.CULL_FACE);
          gl.cullFace(gl.BACK);
          gl.frontFace(gl.CW);
          gl.enable(gl.SCISSOR_TEST);
          gl.clearColor(0, 0, 0, 0);
          gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
          gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
          backend = {
            canvas,
            gl,
            program,
            vao,
            vbo,
            ibo,
            uViewport: gl.getUniformLocation(program, 'u_viewport'),
            uSrc: gl.getUniformLocation(program, 'u_src'),
            uTexSize: gl.getUniformLocation(program, 'u_texSize'),
            maxTex: gl.getParameter(gl.MAX_TEXTURE_SIZE) || 4096,
            vertBuf: new Float32Array(2048),
            vboCap: 0,
            iboCap: 0,
            lastIndexKey: null,
            isFull: false,
            lost: false,
          };
          resetAtlas(backend);
          canvas.addEventListener?.('webglcontextlost', (e) => {
            e.preventDefault?.();
            backend.lost = true;
          });
          canvas.addEventListener?.('webglcontextrestored', () => {
            glBackends.delete(makeCanvas);
          });
        } else {
          gl.deleteProgram(program);
        }
      } else {
        if (vs) gl.deleteShader(vs);
        if (fs) gl.deleteShader(fs);
      }
    }
  } catch {
    backend = null;
  }
  glBackends.set(makeCanvas, backend);
  return backend;
}

function premultiplyBytes(raw) {
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 4) {
    const a = raw[i + 3];
    if (a === 255) {
      out[i] = raw[i];
      out[i + 1] = raw[i + 1];
      out[i + 2] = raw[i + 2];
      out[i + 3] = 255;
    } else if (a > 0) {
      const f = a / 255;
      out[i] = Math.round(raw[i] * f);
      out[i + 1] = Math.round(raw[i + 1] * f);
      out[i + 2] = Math.round(raw[i + 2] * f);
      out[i + 3] = a;
    }
  }
  return out;
}

function isCanvasSource(src) {
  return typeof src?.getContext === 'function';
}

function toImageData(src) {
  if (isCanvasSource(src)) {
    return src.getContext('2d').getImageData(0, 0, src.width, src.height);
  }
  return src;
}

export function createPainter(makeCanvas) {
  let canvas, ctx, pixels;
  let texBackend = null,
    glTex = null,
    texW = 0,
    texH = 0,
    lastSrc = null,
    cachedTris = null,
    cachedIndices = null,
    cachedIndexCount = 0;

  function ensureCanvas(w, h, withPixels) {
    if (!canvas || canvas.width < w || canvas.height < h) {
      canvas = makeCanvas(
        Math.max(canvas?.width || 0, Math.ceil(w / 64) * 64),
        Math.max(canvas?.height || 0, Math.ceil(h / 64) * 64),
      );
      ctx = canvas.getContext('2d');
      pixels = null;
    }
    if (withPixels && !pixels) {
      pixels = ctx.createImageData(canvas.width, canvas.height);
    }
  }

  function paintWebGL(backend, c, mesh, src, x, y, left, top, w, h, overlay) {
    const { gl } = backend;
    if (
      backend.lost ||
      gl.isContextLost?.() ||
      w > backend.maxTex ||
      h > backend.maxTex ||
      src.width > backend.maxTex ||
      src.height > backend.maxTex
    ) {
      return false;
    }
    const numVerts = mesh.vertices.length;
    const numTris = mesh.triangles.length;
    if (!numVerts || !numTris) return true;

    // Allocate a disjoint tile on the shared atlas canvas (with 2px gutter) so
    // deferred Canvas 2D drawImage calls never read overwritten pixels.
    const pw = w + 2;
    const ph = h + 2;
    const atlasW = gl.drawingBufferWidth ?? backend.canvas.width;
    const atlasH = gl.drawingBufferHeight ?? backend.canvas.height;
    if (atlasW !== backend.canvas.width || atlasH !== backend.canvas.height)
      return false;
    const giveUp = () => {
      backend.isFull = true;
      return false;
    };
    if (pw + 1 > atlasW || ph + 1 > atlasH) return giveUp();
    let slotX = backend.packX;
    let slotY = backend.packY;
    let nextRowH = backend.rowH;
    if (slotX + pw > atlasW) {
      slotX = 1;
      slotY += nextRowH;
      nextRowH = 0;
    }
    if (slotY + ph > atlasH) return giveUp();
    backend.packX = slotX + pw;
    backend.packY = slotY;
    backend.rowH = Math.max(nextRowH, ph);

    if (!backend.frameCleared) {
      gl.disable(gl.SCISSOR_TEST);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.SCISSOR_TEST);
      backend.frameCleared = true;
    }

    if (texBackend !== backend) {
      texBackend = backend;
      glTex = null;
      lastSrc = null;
      texW = texH = 0;
    }
    if (!glTex) {
      glTex = gl.createTexture();
      if (!glTex) return false;
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, glTex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    } else {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, glTex);
    }

    const dynamicCanvas = isCanvasSource(src);
    if (dynamicCanvas || src !== lastSrc) {
      const sameSize = src.width === texW && src.height === texH;
      if (
        dynamicCanvas ||
        (typeof ImageData !== 'undefined' && src instanceof ImageData)
      ) {
        if (sameSize) {
          gl.texSubImage2D(
            gl.TEXTURE_2D,
            0,
            0,
            0,
            gl.RGBA,
            gl.UNSIGNED_BYTE,
            src,
          );
        } else {
          gl.texImage2D(
            gl.TEXTURE_2D,
            0,
            gl.RGBA,
            gl.RGBA,
            gl.UNSIGNED_BYTE,
            src,
          );
          texW = src.width;
          texH = src.height;
        }
      } else {
        const bytes = premultiplyBytes(src.data);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
        if (sameSize) {
          gl.texSubImage2D(
            gl.TEXTURE_2D,
            0,
            0,
            0,
            src.width,
            src.height,
            gl.RGBA,
            gl.UNSIGNED_BYTE,
            bytes,
          );
        } else {
          gl.texImage2D(
            gl.TEXTURE_2D,
            0,
            gl.RGBA,
            src.width,
            src.height,
            0,
            gl.RGBA,
            gl.UNSIGNED_BYTE,
            bytes,
          );
          texW = src.width;
          texH = src.height;
        }
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      }
      lastSrc = src;
    }

    const neededFloats = numVerts * 4;
    if (backend.vertBuf.length < neededFloats) {
      let cap = backend.vertBuf.length;
      while (cap < neededFloats) cap *= 2;
      backend.vertBuf = new Float32Array(cap);
    }
    const vb = backend.vertBuf;
    const verts = mesh.vertices;
    const uvs = mesh.uv;
    for (let i = 0; i < numVerts; i++) {
      const o = i * 4;
      vb[o] = verts[i][0];
      vb[o + 1] = verts[i][1];
      vb[o + 2] = uvs[i][0];
      vb[o + 3] = uvs[i][1];
    }

    gl.bindVertexArray(backend.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, backend.vbo);
    const vView = vb.subarray(0, neededFloats);
    if (neededFloats > backend.vboCap) {
      gl.bufferData(gl.ARRAY_BUFFER, vb.byteLength, gl.DYNAMIC_DRAW);
      backend.vboCap = vb.length;
    }
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, vView);

    if (mesh.triangles !== cachedTris) {
      cachedTris = mesh.triangles;
      cachedIndexCount = numTris * 3;
      if (!cachedIndices || cachedIndices.length < cachedIndexCount) {
        cachedIndices = new Uint32Array(cachedIndexCount);
      }
      for (let i = 0; i < numTris; i++) {
        const tri = cachedTris[i];
        const o = i * 3;
        cachedIndices[o] = tri[0];
        cachedIndices[o + 1] = tri[1];
        cachedIndices[o + 2] = tri[2];
      }
      backend.lastIndexKey = null;
    }

    if (backend.lastIndexKey !== cachedTris) {
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, backend.ibo);
      const iView = cachedIndices.subarray(0, cachedIndexCount);
      if (cachedIndexCount > backend.iboCap) {
        let cap = Math.max(4096, backend.iboCap || 4096);
        while (cap < cachedIndexCount) cap *= 2;
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, cap * 4, gl.DYNAMIC_DRAW);
        backend.iboCap = cap;
      }
      gl.bufferSubData(gl.ELEMENT_ARRAY_BUFFER, 0, iView);
      backend.lastIndexKey = cachedTris;
    }

    // WebGL starts at the bottom left, drawImage at the top left.
    const vy = atlasH - slotY - h;
    gl.viewport(slotX, vy, w, h);
    gl.scissor(slotX, vy, w, h);
    gl.uniform4f(backend.uViewport, left, top, 1 / w, 1 / h);
    gl.uniform4f(backend.uSrc, x, y, 1 / src.width, 1 / src.height);
    gl.uniform2f(backend.uTexSize, src.width, src.height);
    gl.drawElements(gl.TRIANGLES, cachedIndexCount, gl.UNSIGNED_INT, 0);

    if (overlay) {
      ensureCanvas(w, h, false);
      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(backend.canvas, slotX, slotY, w, h, 0, 0, w, h);
      ctx.save();
      ctx.translate(-left, -top);
      ctx.globalCompositeOperation = 'source-atop';
      overlay(ctx);
      ctx.restore();
      c.drawImage(canvas, 0, 0, w, h, left, top, w, h);
    } else {
      c.drawImage(backend.canvas, slotX, slotY, w, h, left, top, w, h);
    }
    return true;
  }

  return (c, mesh, src, x, y, overlay, beforePaint) => {
    const verts = mesh.vertices;
    if (!verts.length) return;
    let minX = Infinity,
      minY = Infinity,
      maxX = -Infinity,
      maxY = -Infinity;
    for (let i = 0; i < verts.length; i++) {
      const vx = verts[i][0],
        vy = verts[i][1];
      if (vx < minX) minX = vx;
      if (vx > maxX) maxX = vx;
      if (vy < minY) minY = vy;
      if (vy > maxY) maxY = vy;
    }
    let left = Math.floor(minX),
      top = Math.floor(minY),
      right = Math.ceil(maxX),
      bottom = Math.ceil(maxY);
    // Skip the lower half of long hair in the close-up camera. Keep a
    // guard band for subpixel filtering, and leave rotated canvases intact.
    if (src.height > 512) {
      const { a, b, c: skew, d, e, f } = c.getTransform();
      if (b === 0 && skew === 0 && a > 0 && d > 0) {
        left = Math.max(left, Math.floor((-e - 2) / a));
        top = Math.max(top, Math.floor((-f - 2) / d));
        right = Math.min(right, Math.ceil((c.canvas.width - e + 2) / a));
        bottom = Math.min(bottom, Math.ceil((c.canvas.height - f + 2) / d));
      }
    }
    const w = right - left,
      h = bottom - top;
    if (w <= 0 || h <= 0) return;

    if (!beforePaint) {
      const backend = getWebGL2(makeCanvas);
      if (backend && paintWebGL(backend, c, mesh, src, x, y, left, top, w, h, overlay)) {
        return;
      }
    }

    ensureCanvas(w, h, true);
    rasterize(mesh, toImageData(src), x, y, pixels, left, top);
    beforePaint?.({ pixels, left, top, w, h });
    ctx.putImageData(pixels, 0, 0);
    if (overlay) {
      ctx.save();
      ctx.translate(-left, -top);
      ctx.globalCompositeOperation = 'source-atop';
      overlay(ctx);
      ctx.restore();
    }
    c.drawImage(canvas, 0, 0, w, h, left, top, w, h);
  };
}

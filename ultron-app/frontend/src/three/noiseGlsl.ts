/**
 * Original, minimal 3D hash/value-noise + fbm + ridged-fbm + curl-noise
 * implementation (standard textbook techniques -- Perlin-style value noise,
 * ridged multifractal creases, and Bridson/Fedkiw-style curl of a noise
 * potential for divergence-free flow fields).
 */
export const NOISE_GLSL = /* glsl */ `
  float hash13(vec3 p) {
    p = fract(p * vec3(443.897, 441.423, 437.195));
    p += dot(p, p.yzx + 19.19);
    return fract((p.x + p.y) * p.z);
  }

  float valueNoise(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    vec3 u = f * f * (3.0 - 2.0 * f);

    float n000 = hash13(i + vec3(0.0, 0.0, 0.0));
    float n100 = hash13(i + vec3(1.0, 0.0, 0.0));
    float n010 = hash13(i + vec3(0.0, 1.0, 0.0));
    float n110 = hash13(i + vec3(1.0, 1.0, 0.0));
    float n001 = hash13(i + vec3(0.0, 0.0, 1.0));
    float n101 = hash13(i + vec3(1.0, 0.0, 1.0));
    float n011 = hash13(i + vec3(0.0, 1.0, 1.0));
    float n111 = hash13(i + vec3(1.0, 1.0, 1.0));

    float nx00 = mix(n000, n100, u.x);
    float nx10 = mix(n010, n110, u.x);
    float nx01 = mix(n001, n101, u.x);
    float nx11 = mix(n011, n111, u.x);

    float nxy0 = mix(nx00, nx10, u.y);
    float nxy1 = mix(nx01, nx11, u.y);

    return mix(nxy0, nxy1, u.z) * 2.0 - 1.0;
  }

  float fbm(vec3 p) {
    float sum = 0.0;
    float amp = 0.5;
    for (int i = 0; i < 4; i++) {
      sum += amp * valueNoise(p);
      p *= 2.02;
      amp *= 0.5;
    }
    return sum;
  }

  // Ridged multifractal noise (0..~1): creates sharp, organic creases and
  // lobe folds like wrinkled glass or folded cerebral membranes.
  float ridgeFbm(vec3 p) {
    float sum = 0.0;
    float amp = 0.54;
    float weight = 1.0;
    for (int i = 0; i < 4; i++) {
      float n = 1.0 - abs(valueNoise(p));
      n = n * n;
      n *= weight;
      weight = clamp(n * 1.45, 0.2, 1.0);
      sum += n * amp;
      p *= 2.08;
      amp *= 0.5;
    }
    return sum;
  }

  // Vector potential built from fbm finite differences -- a divergence-free
  // flow field, so particles drift and swirl without converging to a sink.
  vec3 curlNoise(vec3 p) {
    float eps = 0.09;

    float n1 = fbm(p + vec3(0.0, eps, 0.0));
    float n2 = fbm(p - vec3(0.0, eps, 0.0));
    float n3 = fbm(p + vec3(0.0, 0.0, eps));
    float n4 = fbm(p - vec3(0.0, 0.0, eps));
    float n5 = fbm(p + vec3(eps, 0.0, 0.0));
    float n6 = fbm(p - vec3(eps, 0.0, 0.0));

    float x = (n1 - n2) - (n3 - n4);
    float y = (n3 - n4) - (n5 - n6);
    float z = (n5 - n6) - (n1 - n2);

    return normalize(vec3(x, y, z) + 1e-5);
  }
`;

import { readFileSync } from 'node:fs';
import terser from '@rollup/plugin-terser';

const pkg = JSON.parse(readFileSync('./package.json', 'utf-8'));
const name = 'RealTimeCurve';
const input = 'src/index.js';
const banner = `/*!
 * lib-real-time-curve v${pkg.version}
 * https://github.com/lovense-dev/lib-real-time-curve
 * MIT License
 */`;

export default [
  {
    input,
    output: [
      {
        banner,
        file: 'dist/lib-real-time-curve.cjs.js',
        format: 'cjs',
        exports: 'named',
      },
      {
        banner,
        file: 'dist/lib-real-time-curve.esm.js',
        format: 'es',
      },
      {
        banner,
        file: 'dist/lib-real-time-curve.umd.js',
        format: 'umd',
        name,
        exports: 'named',
      },
    ],
  },
  {
    input,
    output: {
      banner,
      file: 'dist/lib-real-time-curve.umd.min.js',
      format: 'umd',
      name,
      exports: 'named',
      plugins: [terser()],
    },
  },
];

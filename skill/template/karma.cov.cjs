// Wraps the project's karma.conf.js (in the cwd) so lcov coverage lands in $QA_COV_DIR/<pid>/, outside the repo.
// One folder per process: perTest suites run in parallel and must not overwrite each other.
const path = require('path');

module.exports = (config) => {
  require(path.resolve('karma.conf.js'))(config);
  config.set({
    reporters: ['progress', 'coverage-istanbul'],
    coverageIstanbulReporter: { dir: path.join(process.env.QA_COV_DIR, String(process.pid)), reports: ['lcovonly'], fixWebpackSourcePaths: true },
  });
};

export default {
  input: "dist/esm/index.js",
  output: [
    {
      file: "dist/umd/dcp.js",
      format: "umd",
      name: "DCP",
      exports: "named",
      sourcemap: true
    }
  ],
  onwarn(warning, warn) {
    if (warning.code === "THIS_IS_UNDEFINED") return;
    warn(warning);
  }
};

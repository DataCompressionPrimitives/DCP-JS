interface RollupWarning {
  code?: string;
}

const config = {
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
  onwarn(warning: RollupWarning, warn: (warning: RollupWarning) => void): void {
    if (warning.code === "THIS_IS_UNDEFINED") return;
    warn(warning);
  }
};

export default config;

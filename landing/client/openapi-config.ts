import type { ConfigFile } from '@rtk-query/codegen-openapi';

const config: ConfigFile = {
  schemaFile: './openapi.json',
  apiFile: './src/store/api/emptyApi.ts',
  apiImport: 'emptySplitApi',
  outputFile: './src/store/api/generatedApi.ts',
  exportName: 'landingApi',
  hooks: true,
};

export default config;

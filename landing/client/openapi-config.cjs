/** @type {import('@rtk-query/codegen-openapi').ConfigFile} */
const config = {
  schemaFile: './openapi.json',
  apiFile: './src/store/api/emptyApi.ts',
  apiImport: 'emptySplitApi',
  outputFile: './src/store/api/generatedApi.ts',
  exportName: 'landingApi',
  hooks: true,
};

module.exports = config;

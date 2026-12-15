// Vite turns `import x from 'file?url'` into the file's public address.
declare module '*?url' {
  const url: string;
  export default url;
}

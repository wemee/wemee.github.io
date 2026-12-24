declare module 'pako' {
  const pako: { inflate(data: Uint8Array): Uint8Array<ArrayBuffer> | undefined };
  export default pako;
}

/** Only actual Node Buffers are accepted by the raw HTTP upload branch; JSON lookalikes are not raw uploads. */
export function copyRawUploadBody(value: unknown): Buffer | undefined {
  return Buffer.isBuffer(value) ? Buffer.from(value) : undefined;
}

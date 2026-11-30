declare module 'piexifjs' {
  type IFD = Record<number, unknown>;
  export interface ExifDict {
    '0th': IFD;
    Exif: IFD;
    GPS: IFD;
    Interop: IFD;
    '1st': IFD;
    thumbnail: string | null;
  }
  const piexif: {
    /** 接受 JPEG 二进制字符串，或 "Exif\0\0" + TIFF 二进制字符串 */
    load(data: string): ExifDict;
    /** 返回 "Exif\0\0" + TIFF 二进制字符串 */
    dump(d: ExifDict): string;
    insert(exif: string, jpeg: string): string;
    remove(jpeg: string): string;
  };
  export default piexif;
}

import {glossaryTranslation,isEnglishLabel} from './glossary.mjs';
const VI_MARKS=/[ăâđêôơưĂÂĐÊÔƠƯàáảãạằắẳẵặầấẩẫậèéẻẽẹềếểễệìíỉĩịòóỏõọồốổỗộờớởỡợùúủũụừứửữựỳýỷỹỵÀÁẢÃẠẰẮẲẴẶẦẤẨẪẬÈÉẺẼẸỀẾỂỄỆÌÍỈĨỊÒÓỎÕỌỒỐỔỖỘỜỚỞỠỢÙÚỦŨỤỪỨỬỮỰỲÝỶỸỴ]/u;
const VI_PHRASES=/\b(?:luot quay|quay thuong|tong thang|tien thang|tien cuoc|dat cuoc|mua luot|mien phi|xac nhan|lich su|huong dan|tro choi|bat dau|tiep tuc|dang nhap|dang ky|nhan thuong|phan thuong|thanh cong|that bai|khong du|so du|tu dong|am thanh|cai dat|chon muc|dong y|choi ngay|choi lai|ket qua|ket thuc|thong bao|mua them|vong quay|quay lai|tat ca|xoa lich su|quay|cuoc|thoat|huy|choi)\b/i;
export function isVietnameseText(text) {
  const normalized=String(text||'').normalize('NFC').trim();
  if(isEnglishLabel(normalized))return false;
  return /\p{L}/u.test(normalized)&&(VI_MARKS.test(normalized)||Boolean(glossaryTranslation(normalized))||VI_PHRASES.test(normalized.replace(/[^a-zA-Z0-9]+/g,' ')));
}
export function hasVietnameseRegions(asset) {return asset.regions.some(region=>region.vietnamese===true||isVietnameseText(region.text));}
export function autoIncludeVietnamese(asset) {
  asset.vietnamese=hasVietnameseRegions(asset);
  if(!asset.inclusionTouched)asset.included=asset.vietnamese;
  return asset;
}
export function selectedAssets(assets) {return assets.filter(asset=>asset.included&&hasVietnameseRegions(asset));}
export function preserveLetterCase(source,translation) {
  const letters=String(source).replace(/[^\p{L}]/gu,'');
  if(letters&&letters===letters.toLocaleUpperCase('vi'))return translation.toUpperCase();
  return translation;
}

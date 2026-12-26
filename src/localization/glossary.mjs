// Exact UI labels only; longer sentences are left to the Vietnamese → English model.
export const normalizeLabel=text=>String(text).normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[đĐ]/g,'d').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const labels=[
  ['Lượt quay','SPINS'],['Số lượt quay','SPINS'],['Lượt quay miễn phí','FREE SPINS'],['Quay miễn phí','FREE SPINS'],['Miễn phí','FREE'],['Quay','SPIN'],['Quay lại','BACK'],['Quay tự động','AUTO SPIN'],['Tự động quay','AUTO SPIN'],['Tự động','AUTO'],
  ['Mua lượt quay','BUY SPINS'],['Mua lượt quay miễn phí','BUY FREE SPINS'],['Mua tính năng','BUY FEATURE'],['Mua thưởng','BUY BONUS'],['Tiền cược','BET'],['Cược','BET'],['Mức cược','BET AMOUNT'],['Tổng cược','TOTAL BET'],['Đặt cược','PLACE BET'],['Cược tối đa','MAX BET'],
  ['Tiền thắng','WIN'],['Tổng thắng','TOTAL WIN'],['Tổng tiền thắng','TOTAL WIN'],['Thắng','WIN'],['Bạn đã thắng','YOU WON'],['Bạn thắng','YOU WIN'],['Thắng lớn','BIG WIN'],['Siêu thắng','SUPER WIN'],['Thắng cực lớn','MEGA WIN'],['Số dư','BALANCE'],['Nhận','COLLECT'],['Nhận thưởng','COLLECT'],['Phần thưởng','REWARD'],
  ['Lịch sử','HISTORY'],['Lịch sử cược','BET HISTORY'],['Lịch sử giao dịch','TRANSACTION HISTORY'],['Xoá lịch sử','CLEAR HISTORY'],['Xóa lịch sử','CLEAR HISTORY'],['Xác nhận','CONFIRM'],['Đồng ý','OK'],['Hủy','CANCEL'],['Huỷ','CANCEL'],['Đóng','CLOSE'],['Thoát','EXIT'],['Trở về','BACK'],
  ['Bắt đầu','START'],['Tiếp tục','CONTINUE'],['Chơi','PLAY'],['Chơi ngay','PLAY NOW'],['Chơi lại','PLAY AGAIN'],['Thử lại','TRY AGAIN'],['Kết quả','RESULTS'],['Kết thúc','FINISH'],['Thông báo','NOTICE'],['Chúc mừng','CONGRATULATIONS'],
  ['Hướng dẫn','HOW TO PLAY'],['Luật chơi','GAME RULES'],['Bảng trả thưởng','PAYTABLE'],['Cài đặt','SETTINGS'],['Âm thanh','SOUND'],['Nhạc','MUSIC'],['Hiệu ứng','EFFECTS'],['Tốc độ','SPEED'],['Bật','ON'],['Tắt','OFF'],['Bật tất cả','ENABLE ALL'],['Tắt tất cả','DISABLE ALL'],
  ['Đăng nhập','LOG IN'],['Đăng ký','SIGN UP'],['Tài khoản','ACCOUNT'],['Mật khẩu','PASSWORD'],['Nạp tiền','DEPOSIT'],['Rút tiền','WITHDRAW'],['Không đủ số dư','INSUFFICIENT BALANCE'],['Không đủ tiền','INSUFFICIENT FUNDS'],['Vui lòng đợi','PLEASE WAIT'],['Đang tải','LOADING'],['Kết nối lại','RECONNECT'],
];
const dictionary=new Map(labels.map(([source,target])=>[normalizeLabel(source),target]));
export const glossaryTranslation=text=>dictionary.get(normalizeLabel(text))||null;

const englishLabels=new Set([...labels.map(([,target])=>normalizeLabel(target)),...['BONUS','JACKPOT','GRAND','MAJOR','MINOR','MINI','TOTAL WIN','FREE SPINS','BUY','WIN','RETURN','HELP'].map(normalizeLabel)]);
export const isEnglishLabel=text=>englishLabels.has(normalizeLabel(text));

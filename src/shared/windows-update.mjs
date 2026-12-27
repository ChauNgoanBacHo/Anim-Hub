import {UPDATE_REPO,artifactName,newerVersion} from './update-security.mjs';
export const WINDOWS_DOWNLOAD_FOLDER='https://drive.google.com/drive/u/2/folders/1iBsdgxnm3iINH2_pIbsyhCLHieqbcWvn';
export function windowsManualUpdate(release,current) {
  const version=String(release?.tag_name||'').replace(/^v/,'');
  const valid=release&&!release.draft&&!release.prerelease&&/^\d+\.\d+\.\d+$/.test(version);
  const newer=Boolean(valid&&newerVersion(version,current));
  const name=valid?artifactName(version,'win32','x64'):'';
  const url=valid?`https://github.com/${UPDATE_REPO}/releases/download/${encodeURIComponent(release.tag_name)}/${name}`:'';
  const asset=valid&&release.assets?.find(item=>item.name===name&&item.browser_download_url===url&&item.size>0);
  // Never direct a newer local build to an older GitHub portable.
  const usable=asset&&!newerVersion(current,version);
  return {status:'manual',manualUpdate:true,current,latest:valid?version:'',available:newer,error:'',progress:0,
    manualDownloadUrl:usable?url:WINDOWS_DOWNLOAD_FOLDER,manualDownloadSource:usable?'github':'drive',
    manualMessage:'Windows cập nhật thủ công. Hãy tải bản portable mới, giải nén vào folder riêng, đóng app cũ rồi mở XomNhaLa.exe trong folder mới.'};
}

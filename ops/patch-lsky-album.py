"""Enable an explicit, owned album for mole404 3.7.6 API uploads. Run on the image host."""
from pathlib import Path
import hashlib

target = Path('/opt/lsky-pro/data/app/Services/ImageService.php')
assert target.is_file() and not target.is_symlink()
source = target.read_text()
marker = '// personal-site: explicitly selected albums must belong to the authenticated user'
if marker in source:
    print('Owned-album upload support already installed.')
    raise SystemExit(0)
old = '''            // 图片保存至默认相册(若有)
            if ($albumId = $user->configs->get(UserConfigKey::DefaultAlbum)) {'''
new = '''            // personal-site: explicitly selected albums must belong to the authenticated user
            if ($request->exists('album_id')) {
                $albumId = filter_var($request->input('album_id'), FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
                if ($albumId === false || ! $user->albums()->where('id', $albumId)->exists()) {
                    throw new UploadException('所选相册不存在或不属于当前账户');
                }
                $image->album_id = $albumId;
            } elseif ($albumId = $user->configs->get(UserConfigKey::DefaultAlbum)) {'''
if source.count(old) != 1:
    raise SystemExit('Unsupported upstream source; inspect before applying.')
updated = source.replace(old, new, 1)
target.write_text(updated)
print('Installed owned-album upload support; SHA256=' + hashlib.sha256(updated.encode()).hexdigest())

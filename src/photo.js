// 사진 저장. 휴대폰에서는 공유 창으로, 나머지에서는 파일로 내보낸다.
// take: 사진을 담은 캔버스를 돌려주는 함수
export async function savePhoto(button, take) {
  if (button.disabled) return;
  button.disabled = true;
  try {
    const blob = await new Promise((done, fail) =>
        take().toBlob(b => (b ? done(b) : fail(Error('사진을 만들지 못함'))), 'image/jpeg', 0.94),
      ),
      t = new Date(),
      two = v => String(v).padStart(2, '0'),
      name = `목소리로 빚은 그릇 ${t.getFullYear()}${two(t.getMonth() + 1)}${two(t.getDate())}-${two(t.getHours())}${two(t.getMinutes())}${two(t.getSeconds())}.jpg`,
      file = new File([blob], name, { type: 'image/jpeg' });
    // 휴대폰에서는 공유 창에서 사진첩에 저장하거나 바로 보낼 수 있다
    if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
      try {
        return await navigator.share({ files: [file] });
      } catch (e) {
        if (e.name === 'AbortError') return; // 스스로 닫았다
      }
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60e3);
    button.textContent = '저장했어요';
  } catch {
    button.textContent = '저장하지 못했어요';
  } finally {
    button.disabled = false;
    setTimeout(() => (button.textContent = '사진 저장'), 2200);
  }
}

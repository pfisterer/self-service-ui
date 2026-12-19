// Hands a text to the browser as a download with the given file name; the Blob lives only for that click.
export function downloadTextFile(name, text, type = 'text/plain') {
    const url = URL.createObjectURL(new Blob([text], { type }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    // Revoking right after the click can cancel the download in Safari and older Firefox.
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

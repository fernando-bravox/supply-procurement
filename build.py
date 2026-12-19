from pathlib import Path
public = Path('public')
html = (public/'index.html').read_text()
html = html.replace('<link rel="stylesheet" href="style.css" />','<style>'+(public/'style.css').read_text()+'</style>')
html = html.replace('<script src="app.js"></script>', '<script>'+(public/'app.js').read_text()+'</script>')
Path('index.html').write_text(html)

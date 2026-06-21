import os, shutil

# Copy AdminLTE dist files to static folder
root = r"C:\Users\yanha\Desktop\eldercare-system"
src_css = os.path.join(root, "AdminLTE-master", "AdminLTE-master", "dist", "css", "adminlte.min.css")
src_js = os.path.join(root, "AdminLTE-master", "AdminLTE-master", "dist", "js", "adminlte.min.js")
dst_css = os.path.join(root, "static", "css", "adminlte.min.css")
dst_js = os.path.join(root, "static", "js", "adminlte.min.js")

result = []
if os.path.exists(src_css):
    shutil.copy2(src_css, dst_css)
    result.append(f"CSS: {os.path.getsize(dst_css)} bytes")
if os.path.exists(src_js):
    shutil.copy2(src_js, dst_js)
    result.append(f"JS: {os.path.getsize(dst_js)} bytes")

with open(os.path.join(root, "copy_result.txt"), "w") as f:
    f.write("\n".join(result) if result else "FAILED")

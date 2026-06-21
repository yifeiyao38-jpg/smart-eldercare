import shutil, os, sys

# Write output to a file for debugging
log_path = r"C:\Users\yanha\Desktop\eldercare-system\_copy_log.txt"
with open(log_path, "w") as log:
    try:
        src_css = r"C:\Users\yanha\Desktop\eldercare-system\AdminLTE-master\AdminLTE-master\dist\css\adminlte.min.css"
        src_js = r"C:\Users\yanha\Desktop\eldercare-system\AdminLTE-master\AdminLTE-master\dist\js\adminlte.min.js"
        dst_css = r"C:\Users\yanha\Desktop\eldercare-system\static\css\adminlte.min.css"
        dst_js = r"C:\Users\yanha\Desktop\eldercare-system\static\js\adminlte.min.js"

        log.write(f"src_css exists: {os.path.exists(src_css)}\n")
        log.write(f"src_js exists: {os.path.exists(src_js)}\n")

        if os.path.exists(src_css):
            shutil.copy2(src_css, dst_css)
            log.write(f"CSS copied: {os.path.getsize(dst_css)} bytes\n")
        if os.path.exists(src_js):
            shutil.copy2(src_js, dst_js)
            log.write(f"JS copied: {os.path.getsize(dst_js)} bytes\n")

        log.write("DONE\n")
    except Exception as e:
        log.write(f"ERROR: {e}\n")

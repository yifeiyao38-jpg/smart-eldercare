"""启动测试脚本"""
import subprocess, sys, os

log_path = r"C:\Users\yanha\Desktop\eldercare-system\startup_log.txt"
os.chdir(r"C:\Users\yanha\Desktop\eldercare-system")

with open(log_path, "w") as f:
    try:
        import flask
        f.write(f"Flask version: {flask.__version__}\n")
    except ImportError:
        f.write("Flask not installed, installing...\n")
        subprocess.run([sys.executable, "-m", "pip", "install", "flask"],
                      capture_output=True, text=True)
        f.write("Install done\n")

    # try running the app for a few seconds
    proc = subprocess.Popen(
        [sys.executable, "app.py"],
        stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
        text=True
    )
    import time
    time.sleep(3)
    proc.terminate()
    out, _ = proc.communicate(timeout=5)
    f.write(out or "(no output)")
    f.write(f"\nExit code: {proc.returncode}\n")

print("Done")

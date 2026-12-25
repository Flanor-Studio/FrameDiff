"""Run external commands and clean up their process groups on interruption."""

import os
import signal
import subprocess
import sys


def _signal_group(proc, sig):
    try:
        os.killpg(proc.pid, sig)
    except ProcessLookupError:
        pass
    except PermissionError:
        # Darwin can leave a group of zombies after its leader has exited.
        if sys.platform != "darwin" or proc.poll() is None:
            raise


def run_managed(command, *, input=None, timeout=None, cwd=None, stderr=subprocess.PIPE, env=None):
    with subprocess.Popen(command, stdin=subprocess.PIPE if input is not None else None,
                          stdout=subprocess.PIPE, stderr=stderr, text=True, cwd=cwd, env=env,
                          start_new_session=os.name == "posix") as proc:
        try:
            stdout, errors = proc.communicate(input, timeout=timeout)
        except BaseException:
            if os.name == "posix":
                _signal_group(proc, signal.SIGTERM)
            else:
                proc.terminate()
            try:
                proc.communicate(timeout=3)
            except subprocess.TimeoutExpired:
                pass
            finally:
                if os.name == "posix":
                    _signal_group(proc, signal.SIGKILL)
                elif proc.poll() is None:
                    proc.kill()
                proc.wait()
            raise
        return subprocess.CompletedProcess(command, proc.returncode, stdout, errors)

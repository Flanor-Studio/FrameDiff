"""Run external commands and clean up their process groups on interruption."""

import os
import signal
import subprocess


def run_managed(command, *, input=None, timeout=None, cwd=None, stderr=subprocess.PIPE):
    with subprocess.Popen(command, stdin=subprocess.PIPE if input is not None else None,
                          stdout=subprocess.PIPE, stderr=stderr, text=True, cwd=cwd,
                          start_new_session=os.name == "posix") as proc:
        try:
            stdout, errors = proc.communicate(input, timeout=timeout)
        except BaseException:
            if os.name == "posix":
                try:
                    os.killpg(proc.pid, signal.SIGTERM)
                except ProcessLookupError:
                    pass
            else:
                proc.terminate()
            try:
                proc.communicate(timeout=3)
            except subprocess.TimeoutExpired:
                pass
            finally:
                if os.name == "posix":
                    try:
                        os.killpg(proc.pid, signal.SIGKILL)
                    except ProcessLookupError:
                        pass
                elif proc.poll() is None:
                    proc.kill()
                proc.wait()
            raise
        return subprocess.CompletedProcess(command, proc.returncode, stdout, errors)

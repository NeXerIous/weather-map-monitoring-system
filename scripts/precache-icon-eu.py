"""Publish DWD ICON-EU 2 m temperatures for the map server."""

import argparse
import bz2
import hashlib
import io
import json
import os
import re
import sys
import tempfile
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.request import urlopen


BASE_URL = "https://opendata.dwd.de/weather/nwp/icon-eu/grib/"
OUTPUT = Path(__file__).resolve().parents[1] / "data" / "icon-eu"
SOURCE = "DWD"
MODEL = "ICON-EU"
FILE_PATTERN = re.compile(
    r'href="(icon-eu_europe_regular-lat-lon_single-level_(\d{10})_(\d{3})_T_2M\.grib2\.bz2)"'
)
CATALOG_LIMIT = 256 * 1024
COMPRESSED_LIMIT = 8 * 1024 * 1024
GRIB_LIMIT = 16 * 1024 * 1024
TIMEOUT_SECONDS = 20


def parse_utc_hour(value):
    try:
        timestamp = datetime.fromisoformat(value.removesuffix("Z") + "+00:00" if value.endswith("Z") else value)
    except ValueError as error:
        raise argparse.ArgumentTypeError("expected an ISO date and time with a UTC offset") from error

    if timestamp.tzinfo is None or any((timestamp.minute, timestamp.second, timestamp.microsecond)):
        raise argparse.ArgumentTypeError("specify an exact hour with its UTC offset")

    timestamp = timestamp.astimezone(timezone.utc)
    if timestamp.minute:
        raise argparse.ArgumentTypeError("the time must fall on a whole UTC hour")

    return timestamp


def iso_hour(timestamp):
    return timestamp.isoformat(timespec="seconds").replace("+00:00", "Z")


def read_url(url, limit):
    with urlopen(url, timeout=TIMEOUT_SECONDS) as response:
        data = response.read(limit + 1)

    if len(data) > limit:
        raise ValueError(f"Download exceeded {limit} bytes: {url}")

    return data


def select_forecast(first_hour, hour_count):
    cycle = first_hour.replace(hour=first_hour.hour // 3 * 3)
    wanted = [first_hour + timedelta(hours=index) for index in range(hour_count)]
    best = None
    last_error = None

    # Inspect the candidate model runs in order, even if a directory still contains yesterday's run.
    for hours_back in range(0, 24, 3):
        run = cycle - timedelta(hours=hours_back)
        run_id = run.strftime("%Y%m%d%H")
        directory = f"{BASE_URL}{run:%H}/t_2m/"

        try:
            catalog = read_url(directory, CATALOG_LIMIT).decode("utf-8")
        except (OSError, ValueError) as error:
            last_error = error
            continue

        by_hour = {
            run + timedelta(hours=int(lead)): directory + filename
            for filename, catalog_run, lead in FILE_PATTERN.findall(catalog)
            if catalog_run == run_id
        }
        frames = []
        for hour in wanted:
            if hour not in by_hour:
                break
            frames.append((hour, by_hour[hour]))

        if len(frames) == len(wanted):
            return run, frames

        if frames and (best is None or len(frames) > len(best[1])):
            best = (run, frames)

    if best is not None:
        return best

    message = f"DWD has no ICON-EU temperature for {iso_hour(first_hour)} in the recent model runs"
    if last_error:
        message += f" ({last_error})"
    raise ValueError(message)


def grib_time(eccodes, message, date_key, time_key):
    date = int(eccodes.codes_get(message, date_key))
    time = int(eccodes.codes_get(message, time_key))
    return datetime.strptime(f"{date:08d}{time:04d}", "%Y%m%d%H%M").replace(tzinfo=timezone.utc)


def decode(eccodes, np, url, run, hour):
    compressed = read_url(url, COMPRESSED_LIMIT)
    with bz2.BZ2File(io.BytesIO(compressed)) as stream:
        grib = stream.read(GRIB_LIMIT + 1)

    if len(grib) > GRIB_LIMIT:
        raise ValueError("The decompressed GRIB exceeds the size limit")

    message = eccodes.codes_new_from_message(grib)

    try:
        if (eccodes.codes_get(message, "gridType") != "regular_ll"
                or eccodes.codes_get(message, "shortName") not in {"2t", "t"}
                or eccodes.codes_get(message, "typeOfLevel") != "heightAboveGround"
                or eccodes.codes_get(message, "level") != 2
                or eccodes.codes_get(message, "units") != "K"):
            raise ValueError("Expected 2 m air temperature in Kelvin on a regular lat/lon grid")

        if (grib_time(eccodes, message, "dataDate", "dataTime") != run
                or grib_time(eccodes, message, "validityDate", "validityTime") != hour):
            raise ValueError("GRIB model run or valid time does not match the catalog")

        cols = int(eccodes.codes_get(message, "Ni"))
        rows = int(eccodes.codes_get(message, "Nj"))
        step_lon = float(eccodes.codes_get(message, "iDirectionIncrementInDegrees"))
        step_lat = float(eccodes.codes_get(message, "jDirectionIncrementInDegrees"))
        if not (cols > 1 and rows > 1 and step_lon > 0 and step_lat > 0):
            raise ValueError("Invalid GRIB grid dimensions")

        lons = (eccodes.codes_get_array(message, "longitudes") + 180) % 360 - 180
        lats = eccodes.codes_get_array(message, "latitudes")
        kelvin = eccodes.codes_get_values(message)
    finally:
        eccodes.codes_release(message)

    if not (lons.size == lats.size == kelvin.size == cols * rows):
        raise ValueError("Incomplete GRIB grid")

    west = float(lons.min())
    south = float(lats.min())
    x = (lons - west) / step_lon
    y = (lats - south) / step_lat
    col_index = np.rint(x).astype(np.intp)
    row_index = np.rint(y).astype(np.intp)

    if (col_index.max() != cols - 1 or row_index.max() != rows - 1
            or not np.allclose(x, col_index, rtol=0, atol=1e-4)
            or not np.allclose(y, row_index, rtol=0, atol=1e-4)):
        raise ValueError("Unexpected positions in the ICON-EU grid")

    if not np.all(np.isfinite(kelvin) & (kelvin > 100) & (kelvin < 400)):
        raise ValueError("Missing or invalid ICON-EU temperatures")

    # Normalize GRIB scanning order to south → north, west → east.
    celsius = np.full((rows, cols), np.nan, dtype="<f4")
    celsius[row_index, col_index] = kelvin - 273.15
    if np.isnan(celsius).any():
        raise ValueError("Duplicate or missing coordinates in the ICON-EU grid")

    grid = {
        "west": west, "south": south, "stepLon": step_lon,
        "stepLat": step_lat, "cols": cols, "rows": rows,
    }

    return grid, celsius.tobytes()


def atomic_write(path, data):
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as temporary:
        temporary_path = Path(temporary.name)

    try:
        temporary_path.write_bytes(data)
        os.replace(temporary_path, path)
    finally:
        temporary_path.unlink(missing_ok=True)


def reusable_frames(output, run):
    try:
        manifest = json.loads((output / "meta.json").read_text(encoding="utf-8"))
        if manifest["runTime"] != iso_hour(run) or manifest["model"] != MODEL:
            return None, {}

        grid = manifest["grid"]
        frame_size = grid["rows"] * grid["cols"] * 4
        if not isinstance(frame_size, int) or frame_size <= 0:
            return None, {}

        frames = {}
        for frame in manifest["frames"]:
            filename = frame["file"]
            if isinstance(filename, str) and re.fullmatch(r"temperature_[\w]+\.f32", filename):
                frame_path = output / filename
                if frame_path.is_file() and frame_path.stat().st_size == frame_size:
                    frames[frame["validTime"]] = filename
        return (grid, frames) if frames else (None, {})
    except (OSError, KeyError, TypeError, ValueError):
        return None, {}


def publish(eccodes, np, output, run, forecast):
    grid, published_frames = reusable_frames(output, run)
    frames = []
    output.mkdir(parents=True, exist_ok=True)
    run_id = run.strftime("%Y%m%dT%HZ")

    for hour, url in forecast:
        valid_time = iso_hour(hour)
        if valid_time in published_frames:
            frames.append({"validTime": valid_time, "file": published_frames[valid_time]})
            print(f"Reused local ICON-EU frame {valid_time}", flush=True)
            continue

        new_grid, data = decode(eccodes, np, url, run, hour)
        if grid is not None and new_grid != grid:
            raise ValueError("The grid has changed within the forecast")

        grid = new_grid
        digest = hashlib.sha256(data).hexdigest()[:16]
        filename = f"temperature_{run_id}_{hour:%Y%m%dT%HZ}_{digest}.f32"
        atomic_write(output / filename, data)
        frames.append({"validTime": valid_time, "file": filename})
        print(f"Prepared {valid_time} ({len(data):,} bytes)", flush=True)

    manifest = {
        "source": SOURCE, "model": MODEL, "runTime": iso_hour(run),
        "grid": grid, "frames": frames,
    }
    atomic_write(output / "meta.json", (json.dumps(manifest, indent=2) + "\n").encode("utf-8"))
    print(f"Published {len(frames)} ICON-EU frames from {iso_hour(run)} in {output}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--time", type=parse_utc_hour, help="first valid ISO hour, defaults to the current UTC hour")
    parser.add_argument("--hours", type=int, default=7, help="number of hourly frames, including the first (1–25)")
    args = parser.parse_args()
    if not 1 <= args.hours <= 25:
        parser.error("--hours must be between 1 and 25")

    try:
        import eccodes
        import numpy as np
    except (ImportError, OSError, RuntimeError) as error:
        parser.exit(1, f"Install the dependencies with: python -m pip install -r scripts/requirements-icon-eu.txt\n{error}\n")

    first_hour = args.time or datetime.now(timezone.utc).replace(minute=0, second=0, microsecond=0)

    try:
        run, frames = select_forecast(first_hour, args.hours)
        if len(frames) < args.hours:
            print(f"DWD has {len(frames)} consecutive hourly frames; requested {args.hours}.", file=sys.stderr)
        publish(eccodes, np, OUTPUT, run, frames)
    except (eccodes.CodesInternalError, OSError, ValueError) as error:
        parser.exit(1, f"ICON-EU update failed: {error}\n")


if __name__ == "__main__":
    main()

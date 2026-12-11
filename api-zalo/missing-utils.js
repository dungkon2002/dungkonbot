import JSONbig from "json-bigint";
import fs from "node:fs";
import path from "node:path";
import axios from "axios";
import sharp from "sharp";
import { exec } from "node:child_process";
import { promisify } from "node:util";

const execPromise = promisify(exec);

export const tempDir = path.resolve("./scratch/temp_nqd");
if (!fs.existsSync(tempDir)) {
  fs.mkdirSync(tempDir, { recursive: true });
}

export function deepParseJSON(obj) {
  if (typeof obj === "string") {
    try {
      return deepParseJSON(JSONbig.parse(obj));
    } catch (e) {
      return obj;
    }
  } else if (Array.isArray(obj)) {
    return obj.map(deepParseJSON);
  } else if (typeof obj === "object" && obj !== null) {
    if (obj && typeof obj === "object" && obj.constructor && obj.constructor.name === "BigNumber") {
      return obj.toString();
    }
    return Object.fromEntries(Object.entries(obj).map(([key, value]) => [key, deepParseJSON(value)]));
  }
  return obj;
}

export function logMessageToFile() {}

export function randomIntFromInterval(min, max) { 
  return Math.floor(Math.random() * (max - min + 1) + min); 
}

export function deleteFile(filePath) {
  try {
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  } catch (err) {}
}

export async function execAsync(cmd) {
  try {
    return await execPromise(cmd);
  } catch (err) {
    throw err;
  }
}

export function measureTime(fn) { 
  return fn(); 
}

export function uploadTempFile() { 
  return null; 
}

export function readSettingConfig() { 
  return {}; 
}

export async function getImageInfo(filePath) {
  try {
    const metadata = await sharp(filePath).metadata();
    const stats = fs.statSync(filePath);
    return {
      width: metadata.width || 0,
      height: metadata.height || 0,
      size: stats.size || 0
    };
  } catch (e) {
    return { width: 0, height: 0, size: 0 };
  }
}

export async function downloadFile(url, destPath) {
  const writer = fs.createWriteStream(destPath);
  const response = await axios({
    url,
    method: 'GET',
    responseType: 'stream'
  });
  response.data.pipe(writer);
  return new Promise((resolve, reject) => {
    writer.on('finish', resolve);
    writer.on('error', reject);
  });
}

export function randomIDTemp() { 
  return Date.now(); 
}

export function checkExstentionFileRemote() { 
  return true; 
}

export function getApiKeysMedia() { 
  return [""]; 
}

export function readFileSync(filePath) { 
  return fs.readFileSync(filePath); 
}

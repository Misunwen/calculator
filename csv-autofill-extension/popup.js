let selectedFile = null;

const angleFields = [
    'H_P_degree',
    'H_P_minute',
    'H_P_second',
    'H_R_degree',
    'H_R_minute',
    'H_R_second',
    'Z_P_degree',
    'Z_P_minute',
    'Z_P_second',
    'Z_R_degree',
    'Z_R_minute',
    'Z_R_second'
];

const distanceValueFields = ['觀測值1', '觀測值2', '觀測值3'];

const distanceLabelColumns = ['觀測值', '測段'];

const topFieldMappings = [
    { id: 'NAME', csv: ['廠牌', '品牌'] },
    { id: 'EXTRA_1', csv: ['型號', '機型'] },
    { id: 'EXTRA_2', csv: ['序號', '儀器號碼'] },
    { id: 'EXTRA_6', csv: ['儀器精度(mm)', '儀器精度mm', '精度(mm)', '精度mm', 'mm', 'EXTRA_6'] },
    { id: 'EXTRA_7', csv: ['儀器精度(ppm)', '儀器精度ppm', '精度(ppm)', '精度ppm', 'ppm', 'EXTRA_7'] },
    { id: 'EXTRA_12', csv: ['溫度'] },
    { id: 'EXTRA_13', csv: ['大氣壓力', '氣壓'] },
    { id: 'EXTRA_11', csv: ['校正人員'] }
];

document.addEventListener('DOMContentLoaded', function () {
    document.getElementById('csvFileInput').addEventListener('change', function (event) {
        selectedFile = event.target.files[0] || null;

        if (selectedFile) {
            setStatus(`已選擇檔案：${selectedFile.name}\n按「載入並全部帶入」開始填表。`);
        } else {
            setStatus('請選擇 CSV 檔案');
        }
    });

    document.getElementById('loadAndFillBtn').addEventListener('click', loadAndFill);
    document.getElementById('checkFieldsBtn').addEventListener('click', checkFields);
});

async function loadAndFill() {
    if (!selectedFile) {
        alert('請先選擇 CSV 檔案');
        return;
    }

    try {
        setStatus('正在讀取 CSV...');

        const encoding = document.getElementById('encodingSelect').value;
        const csvText = await readFileText(selectedFile, encoding);        const rows = parseCSV(csvText);

        if (!rows || rows.length < 2) {
            throw new Error('CSV 沒有資料');
        }

        const objects = csvToObjects(rows);

        const sections = detectSections(objects[0]);

        if (!sections.angle && !sections.distance) {
            throw new Error(
                'CSV 缺少角度欄位（回數/照準點/H_P_degree…）\n' +
                '或距離欄位（觀測值/觀測值1、觀測值2、觀測值3）'
            );
        }

        const tab = await getActiveTab();

        setStatus('CSV 已讀取，正在填入網頁...');

        chrome.tabs.sendMessage(tab.id, {
            type: 'AUTO_FILL_TABLE',
            payload: {
                objects: objects,
                angle: sections.angle,
                distance: sections.distance,
                top: sections.top,
                overwrite: true
            }
        }, function (response) {
            if (chrome.runtime.lastError) {
                alert(
                    '無法連線到目前網頁。\n\n' +
                    '請確認：\n' +
                    '1. 目前頁面是表格頁\n' +
                    '2. 安裝或更新插件後，有重新整理表格網頁\n' +
                    '3. 目前頁面不是 chrome:// 或擴充功能頁面'
                );
                setStatus('填入失敗：無法連線到目前網頁');
                return;
            }

            if (!response) {
                alert('沒有收到網頁回應');
                setStatus('填入失敗：沒有收到網頁回應');
                return;
            }

            const summary =
                `填入完成\n\n` +
                `CSV 筆數：${objects.length}\n` +
                `成功填入：${response.filled}\n` +
                `略過欄位：${response.skipped}\n` +
                `找不到欄位：${response.notFound}\n` +
                `資料列錯誤：${response.rowError}`;

            alert(summary);

            setStatus(summary);
        });
    } catch (err) {
        console.error(err);
        alert('處理失敗：' + err.message);
        setStatus('處理失敗：' + err.message);
    }
}

async function checkFields() {
    try {
        const tab = await getActiveTab();

        chrome.tabs.sendMessage(tab.id, {
            type: 'CHECK_FIELDS'
        }, function (response) {
            if (chrome.runtime.lastError) {
                alert('無法檢查欄位，請重新整理目標網頁後再試。');
                return;
            }

            if (!response) {
                alert('沒有收到網頁回應');
                return;
            }

            const angleText = response.angle.ok
                ? '有'
                : `缺少 ${response.angle.missing.length} 個`;

            const distanceText = response.distance.ok
                ? '有'
                : `缺少 ${response.distance.missing.length} 個`;

            alert(
                '檢查完成\n\n' +
                `角度欄位：${angleText}\n` +
                `距離欄位：${distanceText}`
            );
        });
    } catch (err) {
        alert('檢查失敗：' + err.message);
    }
}

function detectSections(firstRow) {
    if (!firstRow) {
        throw new Error('CSV 沒有有效資料');
    }

    const roundColumn = findColumnName(firstRow, ['回數', '測回數', 'round', 'Round']);
    const pointColumn = findColumnName(firstRow, ['照準點', '點位', 'point', 'Point']);

    let angle = null;

    if (roundColumn && pointColumn && angleFields.every(field => field in firstRow)) {
        angle = {
            fields: angleFields,
            roundColumn: roundColumn,
            pointColumn: pointColumn
        };
    }

    const labelColumn = findColumnName(firstRow, distanceLabelColumns);

    let distance = null;

    if (labelColumn && distanceValueFields.every(field => field in firstRow)) {
        distance = {
            labelColumn: labelColumn,
            valueFields: distanceValueFields
        };
    }

    const mappings = [];

    topFieldMappings.forEach(mapping => {
        const column = findColumnName(firstRow, mapping.csv);

        if (column) {
            mappings.push({ csv: column, id: mapping.id });
        }
    });

    const top = mappings.length > 0 ? { mappings: mappings } : null;

    return {
        angle: angle,
        distance: distance,
        top: top
    };
}

function findColumnName(row, possibleNames) {
    for (const name of possibleNames) {
        if (Object.prototype.hasOwnProperty.call(row, name)) {
            return name;
        }
    }

    return '';
}

function getActiveTab() {
    return new Promise((resolve, reject) => {
        chrome.tabs.query({
            active: true,
            currentWindow: true
        }, function (tabs) {
            if (chrome.runtime.lastError) {
                reject(chrome.runtime.lastError);
                return;
            }

            if (!tabs || !tabs[0]) {
                reject(new Error('找不到目前分頁'));
                return;
            }

            resolve(tabs[0]);
        });
    });
}

function setStatus(text) {
    document.getElementById('statusText').textContent = text;
}

function readFileText(file, encoding) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();

        reader.onload = function () {
            try {
                const bytes = new Uint8Array(reader.result);
                resolve(decodeBytes(bytes, encoding));
            } catch (err) {
                reject(err);
            }
        };

        reader.onerror = function () {
            reject(reader.error || new Error('檔案讀取失敗'));
        };

        reader.readAsArrayBuffer(file);
    });
}

function decodeBytes(bytes, encoding) {
    if (encoding && encoding !== 'auto') {
        return new TextDecoder(encoding).decode(bytes);
    }

    if (bytes.length >= 2 && bytes[0] === 0xFF && bytes[1] === 0xFE) {
        return new TextDecoder('utf-16le').decode(bytes.subarray(2));
    }

    if (bytes.length >= 2 && bytes[0] === 0xFE && bytes[1] === 0xFF) {
        return new TextDecoder('utf-16be').decode(bytes.subarray(2));
    }

    if (bytes.length >= 3 && bytes[0] === 0xEF && bytes[1] === 0xBB && bytes[2] === 0xBF) {
        return new TextDecoder('utf-8').decode(bytes.subarray(3));
    }

    if (isDecodable(bytes, 'utf-8')) {
        return new TextDecoder('utf-8').decode(bytes);
    }

    if (isDecodable(bytes, 'big5')) {
        return new TextDecoder('big5').decode(bytes);
    }

    if (isDecodable(bytes, 'gbk')) {
        return new TextDecoder('gbk').decode(bytes);
    }

    return new TextDecoder('utf-8').decode(bytes);
}

function isDecodable(bytes, encoding) {
    try {
        new TextDecoder(encoding, { fatal: true }).decode(bytes);
        return true;
    } catch (err) {
        return false;
    }
}

function csvToObjects(rows) {
    const headers = rows[0].map(header => {
        return String(header)
            .replace(/^\uFEFF/, '')
            .trim();
    });

    return rows
        .slice(1)
        .filter(row => row.some(cell => String(cell).trim() !== ''))
        .map(row => {
            const obj = {};

            headers.forEach((header, index) => {
                obj[header] = row[index] !== undefined
                    ? String(row[index]).trim()
                    : '';
            });

            return obj;
        });
}

function parseCSV(text) {
    const rows = [];
    let row = [];
    let cell = '';
    let inQuotes = false;

    for (let i = 0; i < text.length; i++) {
        const char = text[i];
        const nextChar = text[i + 1];

        if (char === '"' && inQuotes && nextChar === '"') {
            cell += '"';
            i++;
        } else if (char === '"') {
            inQuotes = !inQuotes;
        } else if (char === ',' && !inQuotes) {
            row.push(cell);
            cell = '';
        } else if ((char === '\n' || char === '\r') && !inQuotes) {
            if (char === '\r' && nextChar === '\n') {
                i++;
            }

            row.push(cell);
            rows.push(row);

            row = [];
            cell = '';
        } else {
            cell += char;
        }
    }

    if (cell !== '' || row.length > 0) {
        row.push(cell);
        rows.push(row);
    }

    return rows;
}

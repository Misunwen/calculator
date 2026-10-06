(function () {
    'use strict';

    const pointIndexMap = {
        '高點': 0,
        '平點': 1,
        '參點': 2,
        '参點': 2
    };

    const distanceRowCount = 15;
    const distanceValueCount = 3;

    chrome.runtime.onMessage.addListener(function (message, sender, sendResponse) {
        if (!message || !message.type) {
            return;
        }

        if (message.type === 'CHECK_FIELDS') {
            sendResponse(checkFields());
            return true;
        }

        if (message.type === 'AUTO_FILL_TABLE') {
            const result = autoFillTable(message.payload);
            sendResponse(result);
            return true;
        }
    });

    function checkFields() {
        const angleTestFields = [
            'H_P_degree[0]',
            'H_P_minute[0]',
            'H_P_second[0]',
            'H_R_degree[0]',
            'H_R_minute[0]',
            'H_R_second[0]',
            'Z_P_degree[0]',
            'Z_P_minute[0]',
            'Z_P_second[0]',
            'Z_R_degree[0]',
            'Z_R_minute[0]',
            'Z_R_second[0]'
        ];

        const angleMissing = [];

        angleTestFields.forEach(name => {
            if (!document.getElementsByName(name)[0]) {
                angleMissing.push(name);
            }
        });

        const distanceMissing = [];

        for (let i = 1; i <= distanceRowCount; i++) {
            for (let j = 1; j <= distanceValueCount; j++) {
                const id = `num_${i}_${j}`;

                if (!document.getElementById(id)) {
                    distanceMissing.push(id);
                }
            }
        }

        return {
            angle: {
                ok: angleMissing.length === 0,
                missing: angleMissing
            },
            distance: {
                ok: distanceMissing.length === 0,
                missing: distanceMissing
            }
        };
    }

    function autoFillTable(payload) {
        payload = payload || {};

        const objects = payload.objects || [];
        const overwrite = payload.overwrite !== false;

        const totals = {
            filled: 0,
            skipped: 0,
            notFound: 0,
            rowError: 0
        };

        if (payload.top) {
            fillTopFields(objects, payload.top, overwrite, totals);
        }

        if (payload.angle) {
            fillAngle(objects, payload.angle, overwrite, totals);
        }

        if (payload.distance) {
            fillDistance(objects, payload.distance, overwrite, totals);
        }

        return totals;
    }

    function fillTopFields(objects, top, overwrite, totals) {
        const mappings = top.mappings || [];

        mappings.forEach(mapping => {
            const value = firstNonEmpty(objects, mapping.csv);

            if (value === '') {
                totals.skipped++;
                return;
            }

            const input = document.getElementById(mapping.id);

            if (!input) {
                console.warn(`找不到網頁欄位：${mapping.id}`);
                totals.notFound++;
                return;
            }

            if (!overwrite && String(input.value).trim() !== '') {
                totals.skipped++;
                return;
            }

            setInputValue(input, value, false);
            totals.filled++;
        });
    }

    function firstNonEmpty(objects, column) {
        for (const row of objects) {
            const value = row[column];

            if (value !== undefined && value !== null && String(value).trim() !== '') {
                return String(value).trim();
            }
        }

        return '';
    }

    function fillAngle(objects, angle, overwrite, totals) {
        const fields = angle.fields || [];
        const roundColumn = angle.roundColumn;
        const pointColumn = angle.pointColumn;

        objects.forEach((row, rowIndex) => {
            const roundText = row[roundColumn];
            const pointText = row[pointColumn];

            const round = parseInt(String(roundText).trim(), 10);
            const pointName = String(pointText).trim();

            const pointOffset = pointIndexMap[pointName];

            if (!round || pointOffset === undefined) {
                console.warn(`CSV 第 ${rowIndex + 2} 行：回數或照準點錯誤`, row);
                totals.rowError++;
                return;
            }

            const inputIndex = (round - 1) * 3 + pointOffset;

            fields.forEach(field => {
                const value = row[field];

                if (value === undefined || value === null || String(value).trim() === '') {
                    totals.skipped++;
                    return;
                }

                const inputName = `${field}[${inputIndex}]`;

                const input = document.getElementsByName(inputName)[0];

                if (!input) {
                    console.warn(`找不到網頁欄位：${inputName}`);
                    totals.notFound++;
                    return;
                }

                if (!overwrite && String(input.value).trim() !== '') {
                    totals.skipped++;
                    return;
                }

                setInputValue(input, value);
                totals.filled++;
            });
        });
    }

    function fillDistance(objects, distance, overwrite, totals) {
        const labelColumn = distance.labelColumn;
        const valueFields = distance.valueFields || [];

        objects.forEach((row, rowIndex) => {
            const label = String(row[labelColumn] === undefined ? '' : row[labelColumn]).trim();
            const rowNumber = findDistanceRowNumber(label);

            if (rowNumber === 0) {
                console.warn(`CSV 第 ${rowIndex + 2} 行：找不到觀測值列「${label}」`);
                totals.rowError++;
                return;
            }

            valueFields.forEach((field, columnIndex) => {
                const value = row[field];

                if (value === undefined || value === null || String(value).trim() === '') {
                    totals.skipped++;
                    return;
                }

                const inputId = `num_${rowNumber}_${columnIndex + 1}`;
                const input = document.getElementById(inputId);

                if (!input) {
                    console.warn(`找不到網頁欄位：${inputId}`);
                    totals.notFound++;
                    return;
                }

                if (!overwrite && String(input.value).trim() !== '') {
                    totals.skipped++;
                    return;
                }

                setInputValue(input, value);
                totals.filled++;
            });
        });
    }

    function findDistanceRowNumber(label) {
        const target = canonicalLabel(label);

        if (target === '') {
            return 0;
        }

        for (let i = 1; i <= distanceRowCount; i++) {
            const cell = document.getElementById(`num_${i}_0`);

            if (cell && canonicalLabel(cell.textContent) === target) {
                return i;
            }
        }

        return 0;
    }

    const monthNames = {
        jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
        jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12
    };

    function canonicalLabel(text) {
        const s = String(text == null ? '' : text).trim().replace(/^'/, '');

        if (s === '') {
            return '';
        }

        let m = s.match(/^(\d+)\s*-\s*(\d+)$/);

        if (m) {
            return normalizePair(m[1], m[2]);
        }

        m = s.match(/^(\d{4})[\/\-.](\d{1,2})[\/\-.](\d{1,2})$/);

        if (m) {
            return normalizePair(m[2], m[3]);
        }

        m = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})$/);

        if (m) {
            return normalizePair(m[1], m[2]);
        }

        m = s.match(/^(\d{1,2})[\/.](\d{1,2})$/);

        if (m) {
            return normalizePair(m[1], m[2]);
        }

        m = s.match(/^(?:\d{4}年)?(\d{1,2})月(\d{1,2})日$/);

        if (m) {
            return normalizePair(m[1], m[2]);
        }

        m = s.match(/^(\d{1,2})[\-\s]([A-Za-z]{3,})/);

        if (m && monthNames[m[2].slice(0, 3).toLowerCase()]) {
            return normalizePair(monthNames[m[2].slice(0, 3).toLowerCase()], m[1]);
        }

        m = s.match(/^([A-Za-z]{3,})[\-\s]?(\d{1,2})/);

        if (m && monthNames[m[1].slice(0, 3).toLowerCase()]) {
            return normalizePair(monthNames[m[1].slice(0, 3).toLowerCase()], m[2]);
        }

        if (/^\d{1,6}$/.test(s)) {
            const serial = parseInt(s, 10);

            if (serial > 0 && serial < 80000) {
                const date = excelSerialToDate(serial);

                if (date) {
                    return normalizePair(date.month, date.day);
                }
            }
        }

        return s;
    }

    function normalizePair(a, b) {
        return parseInt(a, 10) + '-' + parseInt(b, 10);
    }

    function excelSerialToDate(serial) {
        const d = new Date(Date.UTC(1970, 0, 1) + (serial - 25569) * 86400000);

        if (isNaN(d.getTime())) {
            return null;
        }

        return {
            month: d.getUTCMonth() + 1,
            day: d.getUTCDate()
        };
    }

    function setInputValue(input, value, interactive) {
        if (interactive !== false) {
            input.focus();
        }

        input.value = String(value).trim();

        input.dispatchEvent(new Event('input', {
            bubbles: true
        }));

        input.dispatchEvent(new Event('change', {
            bubbles: true
        }));

        input.dispatchEvent(new Event('keyup', {
            bubbles: true
        }));

        if (interactive !== false) {
            input.dispatchEvent(new Event('blur', {
                bubbles: true
            }));
        }
    }
})();

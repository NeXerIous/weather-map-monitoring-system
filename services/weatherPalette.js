// Общая раскраска значений по стопам палитры (файл weatherPalettes.json
// клиента содержит те же стопы). Используется тайловым рендерером
// и рендерером whole-world изображений.
function hexToRgb(hex) {
    return [
        parseInt(hex.slice(1, 3), 16),
        parseInt(hex.slice(3, 5), 16),
        parseInt(hex.slice(5, 7), 16)
    ];
}

function colorForValue(stops, value) {
    const first = stops[0];
    const last = stops[stops.length - 1];

    if (value <= first[0]) return hexToRgb(first[1]);
    if (value >= last[0]) return hexToRgb(last[1]);

    for (let index = 0; index < stops.length - 1; index += 1) {
        const [fromValue, fromColor] = stops[index];
        const [toValue, toColor] = stops[index + 1];

        if (value >= fromValue && value <= toValue) {
            const fraction = (value - fromValue) / (toValue - fromValue);
            const from = hexToRgb(fromColor);
            const to = hexToRgb(toColor);

            return from.map((channel, channelIndex) => {
                return Math.round(channel + (to[channelIndex] - channel) * fraction);
            });
        }
    }

    return [200, 200, 200];
}

module.exports = { colorForValue };

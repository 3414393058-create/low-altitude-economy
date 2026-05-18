const { roundFinite } = require('./validation');

function interpolatePoint(origin, destination, fraction) {
  return {
    lng: roundFinite(origin.lng + (destination.lng - origin.lng) * fraction),
    lat: roundFinite(origin.lat + (destination.lat - origin.lat) * fraction),
  };
}

function getSamplePoints(origin, destination) {
  return [
    interpolatePoint(origin, destination, 0),
    interpolatePoint(origin, destination, 0.25),
    interpolatePoint(origin, destination, 0.5),
    interpolatePoint(origin, destination, 0.75),
    interpolatePoint(origin, destination, 1),
  ];
}

function mockWeatherForPosition(pos) {
  const baseTemp = 25 + (pos.lat - 35) * 0.2;
  const temp = roundFinite(baseTemp + (Math.random() - 0.5) * 6);
  const humidity = roundFinite(40 + Math.random() * 50);
  const windSpeed = roundFinite(Math.random() * 8);
  const windDirection = Math.round(Math.random() * 360);

  const weathers = ['晴', '晴', '晴', '晴', '多云', '小雨'];
  const weather = weathers[Math.floor(Math.random() * weathers.length)];

  return { temperature: temp, humidity, weather, windSpeed, windDirection };
}

let weatherApiKey = process.env.WEATHER_API_KEY || null;
let weatherApiEndpoint = process.env.WEATHER_API_ENDPOINT || null;

function configureWeatherApi({ apiKey, endpoint } = {}) {
  if (apiKey) {
    weatherApiKey = apiKey;
  }
  if (endpoint) {
    weatherApiEndpoint = endpoint;
  }
}

async function fetchRealWeather(lat, lng) {
  if (!weatherApiKey) {
    return null;
  }
  const url = weatherApiEndpoint
    ? `${weatherApiEndpoint}?lat=${lat}&lon=${lng}&appid=${weatherApiKey}&units=metric`
    : `https://api.openweathermap.org/data/2.5/weather?lat=${lat}&lon=${lng}&appid=${weatherApiKey}&units=metric`;

  try {
    const lib = url.startsWith('https') ? require('https') : require('http');
    return new Promise((resolve) => {
      lib.get(url, (resp) => {
        let data = '';
        resp.on('data', chunk => data += chunk);
        resp.on('end', () => {
          try {
            const json = JSON.parse(data);
            if (json.cod === 200) {
              resolve({
                temperature: roundFinite(json.main.temp),
                humidity: json.main.humidity,
                windSpeed: roundFinite(json.wind.speed),
                windDirection: json.wind.deg || 0,
                weather: mapWeatherCode(json.weather[0].main),
              });
            } else {
              resolve(null);
            }
          } catch (e) {
            resolve(null);
          }
        });
      }).on('error', () => resolve(null));
    });
  } catch (e) {
    return null;
  }
}

function mapWeatherCode(code) {
  const map = {
    'Clear': '晴', 'Clouds': '多云', 'Drizzle': '小雨',
    'Rain': '大雨', 'Snow': '雪', 'Mist': '雾', 'Fog': '雾',
    'Haze': '雾', 'Thunderstorm': '雷暴', 'Squall': '大雨',
  };
  return map[code] || '晴';
}

async function getRouteWeather(origin, destination) {
  const points = getSamplePoints(origin, destination);
  const samples = [];

  for (const point of points) {
    let w = null;
    if (weatherApiKey) {
      w = await fetchRealWeather(point.lat, point.lng);
    }
    if (!w) {
      w = mockWeatherForPosition(point);
    }
    samples.push({ position: point, ...w });
  }

  return buildRouteWeatherResult(samples);
}

function buildRouteWeatherResult(samples) {
  let worstWeather = null;
  let worstWindPoint = null;
  let worstWeatherPoint = null;

  for (const s of samples) {
    const wsNow = s.windSpeed;
    if (!worstWindPoint || wsNow > worstWindPoint.windSpeed) {
      worstWindPoint = { windSpeed: wsNow, weather: s.weather, position: s.position };
    }

    const wrNow = getWeatherRank(s.weather);
    if (!worstWeatherPoint || wrNow > getWeatherRank(worstWeatherPoint.weather)) {
      worstWeatherPoint = { weather: s.weather, windSpeed: s.windSpeed, position: s.position };
    }
  }

  const worstWindSpeed = worstWindPoint ? worstWindPoint.windSpeed : 0;
  const worstCaseWeather = worstWeatherPoint ? worstWeatherPoint.weather : null;
  const worstCase = { weather: worstCaseWeather, windSpeed: worstWindSpeed, position: worstWeatherPoint ? worstWeatherPoint.position : null };

  const riskLevel = calculateRiskLevel(samples);

  let summary = '';
  const weatherParts = [];
  if (worstCaseWeather && worstCaseWeather !== '晴') weatherParts.push(worstCaseWeather);
  if (worstWindSpeed > 8) weatherParts.push(`强风${worstWindSpeed}m/s`);
  if (weatherParts.length > 0) {
    summary = `航线存在${weatherParts.join('+')}，`;
  }
  switch (riskLevel) {
    case 'no-go': summary += '无法执行任务'; break;
    case 'high': summary += '建议增加30%时间余量'; break;
    case 'medium': summary += '建议增加10%时间余量'; break;
    default: summary += '天气条件适宜飞行';
  }

  return {
    samples,
    worstCase: { weather: worstCase.weather, windSpeed: worstCase.windSpeed, position: worstCase.position },
    riskLevel,
    summary,
  };
}

function getWeatherRank(weather) {
  const rank = { '雷暴': 5, '雪': 4, '大雨': 3, '雾': 3, '小雨': 2, '多云': 1, '晴': 0 };
  return rank[weather] || 0;
}

function calculateRiskLevel(samples) {
  for (const s of samples) {
    if (s.weather === '雷暴') return 'no-go';
    if (s.windSpeed > 18) return 'no-go';
  }
  for (const s of samples) {
    if (s.weather === '大雨' || s.weather === '雪' || s.weather === '雾') return 'high';
    if (s.windSpeed > 12) return 'high';
  }
  for (const s of samples) {
    if (s.weather === '小雨') return 'medium';
    if (s.humidity > 85) return 'medium';
  }
  return 'low';
}

function calculateRouteRiskFactor(riskLevel) {
  switch (riskLevel) {
    case 'no-go': return { allowed: false, factor: null };
    case 'high': return { allowed: true, factor: 1.30 };
    case 'medium': return { allowed: true, factor: 1.10 };
    default: return { allowed: true, factor: 1.0 };
  }
}

module.exports = {
  getRouteWeather,
  getSamplePoints,
  calculateRiskLevel,
  calculateRouteRiskFactor,
  configureWeatherApi,
};

exports.name = "/depnude";

exports.index = async (req, res, next) => {
    const axios = require("axios");

    const url = req.query.url;
    // neu url trong thi tra ve  { data: "vui long nhap link anh" }
    if (!url) return res.json({ data: "vui long nhap link anh" });
    // lay data trong getBase64
    const base64 = await getBase64(url);

    if (base64 != false) {
      // kiem tra base64 neu ( ! [ vi du true them ! vao se la false]) base64 ko phai = false thi chay code trong day

        return axios({
            method: "POST",
            url: "https://clothoff.io/graphql",
            headers: {
                accept: "*/*",
                "accept-language": "vi-VN,vi;q=0.9,fr-FR;q=0.8,fr;q=0.7,en-US;q=0.6,en;q=0.5",
    "apollo-require-preflight": "true",
    "content-type": "multipart/form-data; boundary=----WebKitFormBoundaryvyeh2tbAwTRcCUtU",
    "sec-ch-ua": "\"Google Chrome\";v=\"123\", \"Not:A-Brand\";v=\"8\", \"Chromium\";v=\"123\"",
    "sec-ch-ua-mobile": "?0",
    "sec-ch-ua-platform": "\"Windows\"",
    "sec-fetch-dest": "empty",
    "sec-fetch-mode": "cors",
    "sec-fetch-site": "same-origin",
    "x-auth-ip": "1.54.2.139",
    "x-auth-token": "f3be063e-e446-4dbd-ab02-e0cc7a599306",
    "x-country": "VN",
                cookie: "ga_ab=1; ga_abc=2; innerHeight=9.19; __Host-authjs.csrf-token=02cd660a3a290ad32643b4736d8fc1776142da07a1f9c6356924ac7d1e1fed1a%7C997584209d7ced764a7311433cf21ec31057228d052877051bbb4f0540a82225; cf_clearance=CAbMKDbnBpR9jY_QEOS7mQSCzRp3nqvkg8yN14oa9aU-1713291063-1.0.1.1-tiF0rJB3H6Z2zguF70X1sWvcbFoewJp7lekMpwzycYer1gnwLCZEwLk60mZpzF_WHHSTj8JMbL9u8BHCy2BEvQ; _ga=GA1.1.984266219.1713291040; _fbp=fb.1.1713291040155.1035221704; _ym_uid=1713291042586059829; _ym_d=1713291042; _ym_isad=2; _ym_visorc=b; rulesAccepted=1; __Secure-authjs.callback-url=https%3A%2F%2Fclothoff.io%2F; __Secure-authjs.session-token=f3be063e-e446-4dbd-ab02-e0cc7a599306; _ga_58K5P22HN6=GS1.1.1713291039.1.1.1713291175.0.0.0",
                Referer: "https://clothoff.io/",
                "Referrer-Policy": "same-origin",
            },
            data: {
                data: base64,
            },
        })

            .then(async (ssss) => {
                const { data } = await ssss;
                for (let i = 1; i < 5; i++) {
                return res.json(data.urls[i]);
                console.log(data)
            }})
            .catch((e) => {
                console.log(e);
                return res.json({ data: "da xay ra loi ko mong muon" });
            });
    } else {
      // kiem tra base64 neu = false thi chay code trong day
        return res.json({ data: "Phai la link anh" });
    }
};

// chuyen link anh thanh base64
function getBase64(url) {
  const axios = require("axios");
    return axios
        .get(url, {
            responseType: "arraybuffer",
        })
        .then(async (response) => {
            const data = await response;
            const img_type = data.headers["content-type"];  // get type cua link [image/video]

            const base64 = Buffer.from(data.data, "binary").toString("base64");  // convert [image/video] sang base64
            // dieu kien phai la imange
            if (img_type.startsWith("image/")) {
              // neu hop le la image tra ve base64
                return `data:${img_type};base64,${base64}`;
            } else {
              // neu ko phai la image tra ve false
                return false;
            }
        });
}

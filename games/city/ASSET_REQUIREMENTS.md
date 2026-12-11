# Hướng Dẫn Thay Thế Asset GLB/glTF Chính Thức (Chế Độ Prototype -> Release)

Theo yêu cầu chất lượng, các mô hình nhân vật và phương tiện sinh bằng mã trong giai đoạn hiện tại là **Prototype Stand-ins (mô hình thử nghiệm tạm thời)** — **không phải asset phát hành chính thức**. Hệ thống Babylon.js đã tích hợp sẵn bộ nạp `BABYLON.SceneLoader.ImportMeshAsync` để tự động ưu tiên file `.glb` thật ngay khi bạn đặt đúng đường dẫn bên dưới.

## 1. Thư mục Asset (`games/city/assets/models/`)

- **Nhân vật người có Skeleton + 11 Animation Clips** (`Idle`, `Walking`, `Running`, `Sprinting`, `Jumping`, `Falling`, `Sitting`, `Driving`, `EnteringVehicle`, `ExitingVehicle`, `Interacting`):
  - `assets/models/characters/male.glb`
  - `assets/models/characters/female.glb`
- **Phương tiện thực tế:**
  - `assets/models/vehicles/sedan.glb`
  - `assets/models/vehicles/motorcycle.glb`
  - `assets/models/vehicles/truck.glb`
  - `assets/models/vehicles/bus.glb`
  - `assets/models/vehicles/police.glb`

## 2. Nguồn Asset Hợp Pháp Đề Xuất (Miễn Phí / CC0 / Commercial Friendly)
1. **Nhân vật & Animation Skeleton:**
   - **Ready Player Me** hoặc **MakeHuman** + gắn animation từ **Mixamo** (xuất `.glb` trong Blender, đặt đúng tên AnimationGroup như danh sách trên).
2. **Xe cộ, Tòa nhà & Texture PBR (Normal / Roughness / Metallic):**
   - **Poly Haven** (`polyhaven.com` — 100% CC0 cho texture đường nhựa, bê tông, kính, kim loại, HDRI).
   - **Sketchfab (lọc giấy phép CC0 / CC-BY ghi nguồn hợp lệ)**.

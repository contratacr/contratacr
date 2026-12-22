// Local photo screener (2026-12-22). Reads lines "<key>\t<absolute path>" on stdin and appends one JSON per image to argv[1].
// Only signals: the accept/reject rules live in filtro.mjs, so changing a rule never needs a new scan. No network.
// Never writes the text read in a picture: only counts and the words of a fixed vocabulary.
import Foundation
import Vision
import ImageIO
import CryptoKit

let VERSION=1
let out=FileHandle(forWritingAtPath:CommandLine.arguments[1])!
out.seekToEndOfFile()
let threads=min(8,max(1,Int(CommandLine.arguments.count>2 ? CommandLine.arguments[2]:"6") ?? 6))
let vocab=Set("""
sinpe transferencia transferencias comprobante cuenta cuentas saldo iban movimientos monto banco bac bcr bncr bn nacional popular davivienda scotiabank promerica coopenae coopealianza credomatic tarjeta movil debito credito deposito retiro exitosa exitoso realizada destino origen beneficiario referencia
cedula identidad identificacion pasaporte passport licencia nacimiento vencimiento nacionalidad expediente paciente diagnostico receta dictamen incapacidad certificado certificacion constancia titulo diploma otorga acta firma
factura tiquete electronica subtotal iva impuesto total cajero clave consecutivo receptor emisor cliente contrato recibo proforma cotizacion orden pedido
whatsapp mensaje mensajes escribe escribir chat linea ayer hoy enviar enviado responder reenviado llamada publicacion publicaciones seguidores seguidos seguir comentar comentarios compartir gusta facebook instagram messenger perfil historia historias buscar inicio google maps resenas indicaciones guardar opiniones ajustes configuracion notificaciones
alumno alumnos estudiante estudiantes nino ninos nina ninas kinder graduacion
asada kioscos placa vacante empleo requisitos curriculum
""".split(whereSeparator:{$0==" "||$0=="\n"}).map(String.init))
let labels=Set("adult baby bride bridesmaid ceremony chart child checkbook computer_monitor credit_card crowd currency currency_exchange diagram document entertainer graduation groom handwriting identity id_card illustrations map passport people phone printed_page receipt screenshot singer teen toy tattoo ticket wedding suit clothing swimsuit medicine syringe newspaper envelope sticky_note whiteboard television menu book billboards sign banner storefront food restaurant interior_room interior_shop building vehicle outdoor structure plant land sky machine tool animal dog cat stuffed_animals doll figurine costume swimming hospital classroom playground swing_playground military_uniform weapon gun knife blood lab_coat dancing sport beach art statue poster jewelry eyeglasses grave coffin".split(separator:" ").map(String.init))
func r3(_ x:Double)->Double{(x*1000).rounded()/1000}
let digits8=try! NSRegularExpression(pattern:#"\d[\d\s-]{7,}\d"#),clock=try! NSRegularExpression(pattern:#"^\D{0,3}([01]?\d|2[0-3])[:.][0-5]\d(\s?[ap]\.?\s?m\.?)?\b"#,options:.caseInsensitive)
let price=try! NSRegularExpression(pattern:#"[₡¢$]\s?\d|\b\d{1,3}[.,]\d{3}\b|\b\d{3,5}\b"#),iban=try! NSRegularExpression(pattern:#"CR\s?\d{2}[\s\d]{12,}"#),date=try! NSRegularExpression(pattern:#"\b\d{1,2}[/-]\d{1,2}[/-]\d{2,4}\b"#)
func hits(_ r:NSRegularExpression,_ s:String)->Int{r.numberOfMatches(in:s,range:NSRange(s.startIndex...,in:s))}

func scan(_ key:String,_ path:String)->[String:Any]{
 var o:[String:Any]=["k":key,"v":VERSION]
 guard let at=try? FileManager.default.attributesOfItem(atPath:path),let data=FileManager.default.contents(atPath:path) else{o["err"]="missing";return o}
 o["size"]=data.count;o["mtime"]=((at[.modificationDate] as? Date)?.timeIntervalSince1970 ?? 0).rounded()
 o["sha"]=SHA256.hash(data:data).map{String(format:"%02x",$0)}.joined()
 let opt=[kCGImageSourceCreateThumbnailFromImageAlways:true,kCGImageSourceCreateThumbnailWithTransform:true,kCGImageSourceThumbnailMaxPixelSize:1600] as CFDictionary
 guard let src=CGImageSourceCreateWithData(data as CFData,nil),let img=CGImageSourceCreateThumbnailAtIndex(src,0,opt) else{o["err"]="unreadable";return o}
 let W=Double(img.width),H=Double(img.height);o["w"]=img.width;o["h"]=img.height
 let faces=VNDetectFaceCaptureQualityRequest(),body=VNDetectHumanRectanglesRequest(),upper=VNDetectHumanRectanglesRequest(),cls=VNClassifyImageRequest(),bar=VNDetectBarcodesRequest(),text=VNRecognizeTextRequest(),seg=VNGeneratePersonSegmentationRequest(),docr=VNDetectDocumentSegmentationRequest()
 body.upperBodyOnly=false;upper.upperBodyOnly=true
 text.recognitionLevel = .accurate;text.recognitionLanguages=["es-ES","en-US"];text.usesLanguageCorrection=false
 seg.qualityLevel = .balanced;seg.outputPixelFormat=kCVPixelFormatType_OneComponent8
 for (n,r) in [("face",faces),("body",body),("upper",upper),("cls",cls),("bar",bar),("text",text),("seg",seg),("doc",docr)] as [(String,VNRequest)]{
  do{try VNImageRequestHandler(cgImage:img,options:[:]).perform([r])}catch{
   // A signal that failed is never read as «nothing found».
   o["err"]="vision:"+n;return o}
 }
 func box(_ b:CGRect)->[Double]{[r3(b.minX),r3(1-b.maxY),r3(b.width),r3(b.height)]}
 o["faces"]=(faces.results ?? []).sorted{$0.boundingBox.height>$1.boundingBox.height}.prefix(25).map{box($0.boundingBox)+[r3(Double($0.confidence)),r3(Double($0.faceCaptureQuality ?? -1)),r3(($0.yaw?.doubleValue) ?? 9)]}
 o["nf"]=faces.results?.count ?? 0
 o["bodies"]=((body.results ?? [])).sorted{$0.boundingBox.height>$1.boundingBox.height}.prefix(25).map{box($0.boundingBox)+[r3(Double($0.confidence))]}
 o["upper"]=((upper.results ?? [])).sorted{$0.boundingBox.height>$1.boundingBox.height}.prefix(25).map{box($0.boundingBox)+[r3(Double($0.confidence))]}
 var c:[String:Double]=[:],top:[String]=[]
 for x in (cls.results ?? []).sorted(by:{$0.confidence>$1.confidence}){
  if top.count<8 && x.confidence>0.1{top.append(x.identifier+":"+String(format:"%.2f",x.confidence))}
  if labels.contains(x.identifier)&&x.confidence>0.02{c[x.identifier]=r3(Double(x.confidence))}
 }
 o["labels"]=c;o["top"]=top
 o["bar"]=(bar.results ?? []).map{$0.symbology.rawValue.replacingOccurrences(of:"VNBarcodeSymbology",with:"")}
 if let d=docr.results?.first{o["doc"]=[r3(Double(d.confidence)),r3(d.boundingBox.width*d.boundingBox.height)]}
 if let p=seg.results?.first?.pixelBuffer{
  CVPixelBufferLockBaseAddress(p,.readOnly);defer{CVPixelBufferUnlockBaseAddress(p,.readOnly)}
  let w=CVPixelBufferGetWidth(p),h=CVPixelBufferGetHeight(p),bpr=CVPixelBufferGetBytesPerRow(p),b=CVPixelBufferGetBaseAddress(p)!.assumingMemoryBound(to:UInt8.self)
  var n=0;for y in 0..<h{for x in 0..<w where b[y*bpr+x]>127{n+=1}}
  o["person"]=r3(Double(n)/Double(max(1,w*h)))
 }
 var chars=0,area=0.0,words=Set<String>(),d8=0,pr=0,ib=0,dt=0,clk=false,topLines=0,hs:[Double]=[],lines=0,wc=0
 for t in text.results ?? []{
  guard let s=t.topCandidates(1).first,s.confidence>=0.3 else{continue}
  let b=t.boundingBox;lines+=1;chars+=s.string.filter{!$0.isWhitespace}.count;area+=b.width*b.height;hs.append(b.height)
  if b.maxY>0.945{topLines+=1;if hits(clock,s.string)>0{clk=true}}
  d8+=hits(digits8,s.string);pr+=hits(price,s.string);ib+=hits(iban,s.string);dt+=hits(date,s.string)
  for w in s.string.folding(options:[.diacriticInsensitive,.caseInsensitive],locale:Locale(identifier:"es")).lowercased().split(whereSeparator:{!$0.isLetter}){wc+=1;let k=String(w);if vocab.contains(k){words.insert(k)}}
 }
 hs.sort()
 o["text"]=["lines":lines,"chars":chars,"words":wc,"area":r3(area),"hmed":r3(hs.isEmpty ? 0:hs[hs.count/2]),"hmax":r3(hs.last ?? 0),"top":topLines,"clock":clk,"d8":d8,"price":pr,"iban":ib,"date":dt,"vocab":words.sorted()] as [String:Any]
 _=W;_=H
 return o
}
/// Second pass («caras»): faces in overlapping crops, enlarged. On the whole picture Vision misses a face of 3-4 % of the long side
/// (a cook looking at the camera, 2026-12-22). Boxes are relative to the whole picture, like «faces».
func scanFaces(_ key:String,_ path:String)->[String:Any]{
 var o:[String:Any]=["k":key,"pass":"caras"]
 guard let data=FileManager.default.contents(atPath:path) else{o["err"]="missing";return o}
 o["sha"]=SHA256.hash(data:data).map{String(format:"%02x",$0)}.joined()
 let opt=[kCGImageSourceCreateThumbnailFromImageAlways:true,kCGImageSourceCreateThumbnailWithTransform:true,kCGImageSourceThumbnailMaxPixelSize:1600] as CFDictionary
 guard let src=CGImageSourceCreateWithData(data as CFData,nil),let img=CGImageSourceCreateThumbnailAtIndex(src,0,opt) else{o["err"]="unreadable";return o}
 let W=Double(img.width),H=Double(img.height),side=max(W,H)*0.4,step=side*0.7
 var found:[[Double]]=[]
 func starts(_ L:Double)->[Double]{if L<=side{return [0]};let n=Int(ceil((L-side)/step));return (0...n).map{Double($0)*(L-side)/Double(n)}}
 for y in starts(H){for x in starts(W){
  let r=CGRect(x:x,y:y,width:min(side,W),height:min(side,H)).integral;guard let c=img.cropping(to:r) else{o["err"]="vision:crop";return o}
  let k=1024/Double(max(c.width,c.height)),w=Int(Double(c.width)*k),h=Int(Double(c.height)*k)
  guard let g=CGContext(data:nil,width:w,height:h,bitsPerComponent:8,bytesPerRow:0,space:CGColorSpaceCreateDeviceRGB(),bitmapInfo:CGImageAlphaInfo.noneSkipLast.rawValue) else{o["err"]="vision:ctx";return o}
  g.interpolationQuality = .high;g.draw(c,in:CGRect(x:0,y:0,width:w,height:h));guard let big=g.makeImage() else{o["err"]="vision:ctx";return o}
  let q=VNDetectFaceRectanglesRequest();do{try VNImageRequestHandler(cgImage:big,options:[:]).perform([q])}catch{o["err"]="vision:face";return o}
  for f in q.results ?? []{let b=f.boundingBox;found.append([r3((r.minX+b.minX*r.width)/W),r3((r.minY+(1-b.maxY)*r.height)/H),r3(b.width*r.width/W),r3(b.height*r.height/H),r3(Double(f.confidence))])}
 }}
 o["faces2"]=Array(found.sorted{$0[3]>$1[3]}.prefix(40));return o
}
let facesOnly=CommandLine.arguments.count>3&&CommandLine.arguments[3]=="caras"
let lock=NSLock(),inLock=NSLock()
func next()->String?{inLock.lock();defer{inLock.unlock()};return readLine()}
let g=DispatchGroup();var n=0
for _ in 0..<threads{
 let t=Thread{while let l=next(){autoreleasepool{
  let p=l.split(separator:"\t",maxSplits:1).map(String.init);if p.count==2{
   let o=facesOnly ? scanFaces(p[0],p[1]):scan(p[0],p[1]);let d=try! JSONSerialization.data(withJSONObject:o,options:[.sortedKeys,.withoutEscapingSlashes])
   lock.lock();out.write(d+Data([10]));n+=1;if n%1000==0{FileHandle.standardError.write("  \(n)\n".data(using:.utf8)!)};lock.unlock()
  }}};g.leave()}
 t.stackSize=8<<20;g.enter();t.start()
}
g.wait()

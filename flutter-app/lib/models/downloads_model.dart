class DownloadItemModel {
  final String id;
  final String title;
  final String? description;
  final String? fileUrl;
  final String? fileSize;
  final String? fileType;
  final String? language;
  final String? examCategory;
  final String? type;
  final String? coverImage;
  final int downloadCount;
  final String? createdAt;

  const DownloadItemModel({
    required this.id,
    required this.title,
    this.description,
    this.fileUrl,
    this.fileSize,
    this.fileType,
    this.language,
    this.examCategory,
    this.type,
    this.coverImage,
    this.downloadCount = 0,
    this.createdAt,
  });

  factory DownloadItemModel.fromJson(Map<String, dynamic> json) {
    String? resolvedUrl = json['fileUrl'] ?? json['file_url'] ?? json['url'];
    if (resolvedUrl != null && !resolvedUrl.startsWith('http')) {
      resolvedUrl = resolvedUrl.startsWith('/') 
          ? 'https://finalattemptias.com$resolvedUrl' 
          : 'https://finalattemptias.com/$resolvedUrl';
    }

    String? resolvedCover = json['coverImage'] ?? json['cover_image'] ?? json['thumbnailUrl'] ?? json['imageUrl'];
    if (resolvedCover != null && resolvedCover.trim().isNotEmpty && !resolvedCover.startsWith('http')) {
      resolvedCover = resolvedCover.startsWith('/')
          ? 'https://finalattemptias.com$resolvedCover'
          : 'https://finalattemptias.com/$resolvedCover';
    }

    return DownloadItemModel(
      id: json['id']?.toString() ?? '',
      title: json['title'] ?? json['name'] ?? '',
      description: json['description'],
      fileUrl: resolvedUrl,
      fileSize: json['fileSize'] ?? json['file_size'] ?? json['size'],
      fileType: json['fileType'] ?? json['file_type'] ?? 'PDF',
      language: json['language'] ?? 'Bilingual',
      examCategory: json['examCategory'] ?? json['exam_category'] ?? json['category'],
      type: json['type'],
      coverImage: resolvedCover,
      downloadCount: json['downloadCount'] ?? json['download_count'] ?? 0,
      createdAt: json['createdAt']?.toString() ?? json['created_at']?.toString(),
    );
  }
}

class NCERTBookModel {
  final String id;
  final String subject;
  final int classLevel;
  final String bookName;
  final String title;
  final String language;
  final String? fileUrl;
  final String? description;
  final int sortOrder;

  const NCERTBookModel({
    required this.id,
    required this.subject,
    required this.classLevel,
    required this.bookName,
    required this.title,
    required this.language,
    this.fileUrl,
    this.description,
    this.sortOrder = 0,
  });

  factory NCERTBookModel.fromJson(Map<String, dynamic> json) {
    String? resolvedUrl = json['fileMedia'] is Map 
        ? (json['fileMedia']['url'] ?? json['fileMedia']['path'] ?? json['fileMedia']['storagePath'])
        : (json['fileUrl'] ?? json['url'] ?? json['fileMedia']?.toString());
    
    if (resolvedUrl != null && !resolvedUrl.startsWith('http')) {
      resolvedUrl = resolvedUrl.startsWith('/') 
          ? 'https://finalattemptias.com$resolvedUrl' 
          : 'https://finalattemptias.com/$resolvedUrl';
    }

    return NCERTBookModel(
      id: json['id']?.toString() ?? '',
      subject: json['subject'] ?? 'General',
      classLevel: json['classLevel'] is int ? json['classLevel'] : int.tryParse(json['classLevel']?.toString() ?? '6') ?? 6,
      bookName: json['bookName'] ?? json['book_name'] ?? json['title'] ?? '',
      title: json['title'] ?? '',
      language: json['language'] ?? 'English',
      fileUrl: resolvedUrl,
      description: json['description'],
      sortOrder: json['sortOrder'] ?? json['sort_order'] ?? 0,
    );
  }
}

class PublicationBookModel {
  final String id;
  final String title;
  final String? subtitle;
  final String? description;
  final String? author;
  final double mrp;
  final double price;
  final String? coverImage;
  final String? edition;
  final String? language;
  final int pages;
  final bool inStock;
  /// PDF link for free items (website "Download PDF").
  final String? fileUrl;

  bool get isFree => price <= 0;

  const PublicationBookModel({
    required this.id,
    required this.title,
    this.subtitle,
    this.description,
    this.author,
    required this.mrp,
    required this.price,
    this.coverImage,
    this.edition,
    this.language,
    this.pages = 0,
    this.inStock = true,
    this.fileUrl,
  });

  factory PublicationBookModel.fromJson(Map<String, dynamic> json) {
    String? img = json['coverImage'] ?? json['cover_image'] ?? json['thumbnailUrl'] ?? json['imageUrl'] ?? json['image'];
    double? numOf(dynamic v) => v is num ? v.toDouble() : double.tryParse(v?.toString() ?? '');
    // Website items use price (list) + discountedPrice (selling). No price at all means a free PDF.
    final listPrice = numOf(json['price']) ?? 0.0;
    final selling = numOf(json['discountedPrice']);
    final effectivePrice = (selling != null && selling > 0) ? selling : listPrice;
    final effectiveMrp = numOf(json['mrp']) ?? ((selling != null && selling > 0 && listPrice > selling) ? listPrice : effectivePrice);
    String? file = json['url'] ?? json['fileUrl'];
    if (file != null && file.isNotEmpty && !file.startsWith('http')) {
      file = file.startsWith('/') ? 'https://finalattemptias.com$file' : 'https://finalattemptias.com/$file';
    }
    if (img != null && !img.startsWith('http')) {
      img = img.startsWith('/') ? 'https://finalattemptias.com$img' : 'https://finalattemptias.com/$img';
    }

    return PublicationBookModel(
      id: json['id']?.toString() ?? '',
      title: json['title'] ?? json['name'] ?? '',
      subtitle: json['subtitle'] ?? json['examCategory'],
      description: json['description'],
      author: json['author'] ?? 'Final Attempt Editorial Board',
      mrp: effectiveMrp,
      price: effectivePrice,
      coverImage: img,
      edition: json['edition'] ?? json['editionYear'] ?? 'Latest Edition',
      language: json['language'] ?? 'Bilingual (Hindi / English)',
      pages: json['pages'] is int ? json['pages'] : int.tryParse(json['pages']?.toString() ?? '0') ?? 0,
      inStock: _asBool(json['inStock'] ?? json['in_stock'], true),
      fileUrl: (file != null && file.isNotEmpty) ? file : null,
    );
  }
}

/// The API sends flags as true/false, 1/0 or "1"/"0"; a plain cast fails on 1.
bool _asBool(dynamic v, bool fallback) {
  if (v == null) return fallback;
  if (v is bool) return v;
  if (v is num) return v != 0;
  final s = v.toString().toLowerCase();
  return s == 'true' || s == '1';
}

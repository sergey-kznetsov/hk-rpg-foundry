# MP-09-A — 54 реальных бинарных WebP в main

Дата 2026-11-30. Все 54 согласованные изображения charm-0001…0054 реально опубликованы в GitHub через Git blobs, после проверки SHA. Коммит C1 и C2 до №50: `54af224d527d0a50b42a0f545f6293e8f46cfab5`; №51–54: `e9b081fda45c8e6b56f471901f6f3bd3297c3ca3`. Пути `assets/items/charms/<contentId>.webp`, размер 256×256, прозрачный WebP.

Выпуск 0.4.53 включает байты в релизный ZIP после подтверждения GitHub Actions. **Статус COMMITTED, НЕ LINKED/VERIFIED**: 54 изображения в main, но ещё не связаны с игровым Item.img/реестром; текущие миры и 41 историческая эталонная иконка не изменены. Проверки Foundry E2E не проведены. Для безопасной привязки потребуется отдельная миграция MP-03 (предпросмотр, резервная копия, сохранять пользовательские img).

| ID | Название | WebP SHA256 | Git blob |
|---|---|---|---|
| charm-0001 | Дыхание Ночи | `19dde27b07c0f61b486bb7525b3798e19ed5590a4644df2d235adaa207d032bf` | `35c3c3739454a30db817398bc2a634845c1d3790` |
| charm-0002 | Ловкий Инстинкт | `0652c96160a067645d843a50da8aeeffe9be67cbb7dfd8849656010bd9f75906` | `53e806e063899d9628fd0d95525ba3f9445d0933` |
| charm-0003 | Трюкач | `3a0f52b489b70d95a0127ad1d5d5352fb9696781bcbdbe4ed2f7198a85800485` | `dc3a2948c221f617715fc667dd61a51725a2480c` |
| charm-0004 | Янтарная Чаша | `cfb9edaae293229f948b57aa4e393731ac7677a6bf86ca660c0f4e2d1e2f7e49` | `ef889782d627335e937dfd63ca5ae1dbc3f3e600` |
| charm-0005 | Снайперский Прием | `96c56c527acb0251a1bb9b18d98848013d4d1ce03890a08b0415380269aa5e2b` | `b6962b75250d067a3e0896aede9a7f5a9cad3d69` |
| charm-0006 | Глубокая Фокусировка | `410606cc93eea3c021412b9ee50947136cd29fef17c55b6e0b599f1039fd203d` | `a118e70b3929bc97f127e7545bb77c296d209796` |
| charm-0007 | Сияющая Душа | `a2d606c95dcd4f7d02f54d6da66805c22c7998494de8e20d717a26c7c59c4aa4` | `62e881dee1d93bd89a96c887a73ab3727525dda5` |
| charm-0008 | Панцирь Бальдра | `f19c9438c5cfd5fd843a725365ef9f8cba97221af346b00498247d29bbc9e1b2` | `fe14ca33cdb4d9e1004472d28bb27319e3a06130` |
| charm-0009 | Отнятое Сердце | `7c4c999975c32946e65806c6b9243be44193c266fba788367335bb61356d99b8` | `12161b55bdfac687ac0633a39114add6fabf987a` |
| charm-0010 | Павший Защитник | `f8292b642deaa50e03393970c3dee010089c79087c826f5ad7d4f9487e9528f9` | `c27ccfb253d57d9a0e60ef038c4e7e96fe7e244e` |
| charm-0011 | Блестящая Душа | `5469dda70619d0eb3e37654bb43fad1c605ba65eee4e618e940e852946585e74` | `b4f557fc3e64721a33bf5234d26d54353a8dfcd1` |
| charm-0012 | Ядро Славы | `0e91ba86e5103c21cf21c58787e5e22aad35c65ce72bfdc700c7b5779cdd39c5` | `842902af5ea52639a7ebb32e71420dabba29d2db` |
| charm-0013 | Первый Камень | `d515b61434d20f4df7f3db58488b239c011b73d0f797bc1cefdd0bceeff079bc` | `442a7f68a3f48575c070a31c4177702e49b1d6c8` |
| charm-0014 | Сердце Славы | `c9c101857f43d0ecb6c6bd2ccf04f712bc69c7a862f423aadbf8bdcdd798f39f` | `a7556c35b894c553a3be4850b2e898ca72aeaa26` |
| charm-0015 | Сердце Очага | `21fab73f7ca9706e2a80bae4fe9704e05da21bf18c5871abf8b40172ea5b473e` | `89da62b17c25a1a4d339a8462acbb23d5a75bb39` |
| charm-0016 | Пылающее Чрево | `66d6d75eed434ccaa2925935392323f81a8f7f657e148e40011e265a12dd323a` | `342a8ae0e2554ce36db61beb6777e9cd0b445e7a` |
| charm-0017 | Великая Жадность | `0cd0b414ce080d3dcc84c49817b6dbf60251730b03656ba98760a8efcaf55b4e` | `6809639ba3de6259975b844630dc4b1b55637e01` |
| charm-0018 | Загребущий Рой | `5b768f56d08344dd55a10702c4c12cd091f5c9f6d993dd0adb7ef79da46f30f0` | `0dec3ce82041e299f3f22abdfa8eb3b002884421` |
| charm-0019 | Великое Сердце | `40e7da3ffdcbfee95a79018c7784a6645227b1528f07d67a0570b9930d0f8227` | `b0ceb537bf898bd229d221c1798b71e432de559c` |
| charm-0020 | Великая Сила | `f695ceae8d1836987005a5f38c57b74e56fbd3d9fbe581cffc905d885bb01717` | `f3de9e215537a40315f75589d54465667e457ff8` |
| charm-0021 | Ядро Живокрови | `8019ccc6ec0ec786c189949c189bf23502296bb6c9b6616fd72c97abc6560218` | `a6fdfe1d85e1f37a015dfb9a582af9e91c16eecc` |
| charm-0022 | Сердце Живокрови | `16d8572643e4b6d21bb170094c3fe6157ff7b83b9e63d49ab331c9144be740be` | `fcb3e1815528764642a96858b6bfdec5d5522fb8` |
| charm-0023 | Лёгкий Шаг | `0ed5154652a95948103bdfe5637eb8777bafde5a344a782f5cb50c5a139fd54d` | `c6ec1bab7cf9ae064104ee0689eb42f2fc88a667` |
| charm-0024 | Широкие Карманы | `e71948989857037cdab50610a28d6c4ca7ca174ef15b41b3c5d32ede20c7fe01` | `78c13b61344d82d40e349002181aa7712bd11dee` |
| charm-0025 | Спрятанная Стрекоза | `399c59b98e327a8e507c82da64acc8b49df85cb8297c7027b4688958eeb2375e` | `06bcdaaeb92022976a6e4c318be1adbfbbb02e91` |
| charm-0026 | Кровь Улья | `17a6e14105247cc98aa9fd18f1fa388040a3eebd6ed2cf1bc08255cb7f76f0d6` | `9c08775185e57df1394676122d10c628eac4c7e3` |
| charm-0027 | Метка Союзника | `2c37629b82362e20d7254610e0fe374aa3ad90dba959d02c1ab5d2d3cf9b75f5` | `1c64f55088289b0402dc56c676148b9102ae38fa` |
| charm-0028 | Терпение Охотника | `465256d9602c7e1001397d3a482445338de8444159929f576a38b9394dfc7a9a` | `47bff48de20f0e2db1a032b55c760c0f2ea1ce06` |
| charm-0029 | Облик Унн | `dbc130d8959de4b6f1ed76d8c4e8df6cf8c3e4d561d35816ec0cb6ea282d8019` | `bda452454587c046342ed4a3f935e13ff3f8044f` |
| charm-0030 | Вооружение Духа | `4f6ec29b7acbb1b797223b4072746930998992a6a48517862370054ac87823ce` | `1b32383f5f1ca0295998ebe69bbe7bd3436825f5` |
| charm-0031 | Быстрые Чары | `a1c81f55123e58f39939964efc4c5987a810e617837e2fe2d5e30eeb9b82c45e` | `89ab01ea3b52760a344fe17f7a35144a70104149` |
| charm-0032 | Споровый Гриб | `10c7c4fa60c02607b0c02d0280835035892c9f659d57d67911ee661e36c0c940` | `942f49c35f1f677ba6f1bd82611285e616e07cd9` |
| charm-0033 | Ловкач | `a7438c00b12edb6b38d416c8fb0e6fda58e25215bc4355032d78ca124c8e1a8e` | `3c1fd3d28af3a5ab1e3d72ac2611aa2a20bef103` |
| charm-0034 | Крепкий Панцирь | `2ad9afa996c4cdd2bb06cf581140f7fea0129d3eb29c57197933132274122811` | `b0660894fefbf54440d18bb07d5ae3afcc8fa913` |
| charm-0035 | Возвращающий Рой | `a31d8db7dea2ee4843d66d8d8fcb1e11ed9e16c235c589ccda586be9ebe7b0b2` | `67b9547990e5be76f8aebdc938543609e6f205a4` |
| charm-0036 | Звездное Сияние | `f8681fe6748d1d2a98846d69d6e4548a8559d254e21f664a480c080f1359e189` | `d4bbd932231dd1a8fce7449477387b6b0ba93f0b` |
| charm-0037 | Запасное Снаряжение | `506db17064526db6bc9002450f04a8ca85258ed798b6b6d87e9cefa38b4f42eb` | `2c0148ff8cb97e9ced9d146937d37cee465a7f23` |
| charm-0038 | Герб Защитника | `a38f4c85997d9e4d05756c543f8c412f8196e953e6f49de0e7b54be9ec6e9c3f` | `c74b385d13f0b8af775f011e404240bda913fb21` |
| charm-0039 | Капризный Компасс | `32fe95e25dbcca4b114ae0b98c75aaeb33231c6fe31af8b05494e1422cf9e62b` | `0cf01e495a7d6e3b24f42b9b727fff7fc6082439` |
| charm-0040 | Песнь Гусеничек | `9a7423111c495995f6514e4a7880d3f8bc5d04ada11b2aad3e133b247db8d9e4` | `95bf440ba94614dfa99b488cc42aeb52cb70e307` |
| charm-0041 | Беспечная Мелодия | `d94ab284fda8a490ef925e287b628115cb120af9d526bf60657a84f220ea802a` | `bb2ac6ecc9023d1d2682ea8b9bc7f60a8df5815f` |
| charm-0042 | Песнь Ткача | `efc42c8ec8d2a0c4c30645cab5d587361ca5cb0708eac68a074b3b9536ebfc07` | `fc1bc61534a1b71dbcbed578acdedc07a38f9ba7` |
| charm-0043 | Колючки Страданий | `3411a518bf949ebbc2df4ff12f1452f5327b999f96b3d3bdc50f5eeb1a4869ff` | `60742449debc60d20f97e3194f5120d51a026770` |
| charm-0044 | Наметанный Глаз | `f059e6abbeb8528dc769af2d2bd7188c1ee212335cb7643c81f54aa9bd668979` | `6def839f9aa9af9f589723fdad17391da19d72ac` |
| charm-0045 | Искажённые Песочные Часы | `020820f3931fd921da29ce8f0567fe0a669a3caea7495351e91e363a71bf3521` | `5eec1b3b86cae96ece48c90b9d23c961fd3000f3` |
| charm-0046 | Вращающаяся Шестерня | `c8b87428685f9b6e2b8aa3bd8b4911a384164f102f258770083190453fdb514f` | `38d1a545fd96fc8361e983e9ae9cc9c3e8ac7745` |
| charm-0047 | Метка Хищника | `711ca27b7e13157348dab36ca7ecfa5e25360080ea8e9b26e8df474eecc42bef` | `f04bd2b24e779260666afac7a189f12b7d7c0942` |
| charm-0048 | Выпирающая Мощь | `45d4ce39b11ce7be9278fe15447aac50feff1dc3696bf7603165c8e996266335` | `03cfd55c7ac6b304f5b86b4f3c8e190333cc4a23` |
| charm-0049 | Язык Тёмного Охотника | `5f665f7625e913c00c339d8db8b83d230b82bc8ee4205209e41e52aa593b2458` | `2fa76779bf76f181ee4ea7a4f1db9bc21808bce1` |
| charm-0050 | Дубовый Лотос | `a5f08d06e8f4d4e7740b33a453c7771172dfa2eb0568292e54d31156ce6ab5ec` | `0abe821f1781c6c362fb8957e8f7ef058c554ae7` |
| charm-0051 | Мрачное Око | `b6e43b6d564992dceca04a656f2023da4dd28ae950202e521a0d432fe66d8591` | `7f4ccf8a83a904052443c2a6703855f51b736252` |
| charm-0052 | Поцелуй Паразита | `d81b2e6c19f434a08ba7a2932d2d04d9e730c21aa25873258f864020ca2d6b52` | `672bbd1d911e0a5dc46589ca2cb4a15483fd564d` |
| charm-0053 | Грация Лепестка | `9771eb312b7f4c4e3d32d50eb5440a84404b7e08ed627f82223a291fd77b870c` | `686d8c0b5aa444f4aebcc36b1784230292ea963b` |
| charm-0054 | Взор Славы | `8dd7cb1955f83e59fc1553bf72b6ae1468d3b8bc0ecd12e941503d51f1f72661` | `b3ffb101713ee16a0ca4b5dc703fbff2bc0a0dbf` |

Из 178 согласованных новых изображений в Git сейчас 54; остальные **124** не опубликованы: 118 подготовлены ранее (в недоступном архиве `Farlum_MP09A_handoff_2026-11-29.zip`), 6 G4-A одобрены, но исходный PNG недоступен. Перерисовывать вместо точных одобренных файлов запрещено. Осталось согласовать 62/240, в C2 — 6 амулетов №55–60.
